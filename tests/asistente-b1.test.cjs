const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');

function setup() {
  const cache = new Map(), calls = [], logs = [];
  let token = 'synthetic-bearer', version = 1, generation = 1, invalidations = 0;
  const globals = { Error, console: Object.fromEntries(['log', 'warn', 'error', 'debug', 'info'].map(k => [k, (...args) => logs.push(args)])),
    fetch: (url, options) => new Promise((resolve, reject) => calls.push({ url, options, resolve, reject })) };
  const overrides = {
    './config': { API_BASE_URL: 'https://synthetic.invalid/api/v1' },
    './tokenStorage': { getToken: () => token, getTokenVersion: () => version },
  };
  function load(file) {
    file = path.normalize(file);
    if (cache.has(file)) return cache.get(file);
    const exports = {};
    vm.runInNewContext(ts.transpileModule(fs.readFileSync(file, 'utf8'), {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
    }).outputText, { ...globals, exports, require: name => {
      if (Object.hasOwn(overrides, name)) return overrides[name];
      assert.ok(name.startsWith('.'), 'No external runtime dependency');
      return load(path.join(path.dirname(file), name + '.ts'));
    } });
    cache.set(file, exports); return exports;
  }
  const client = load('src/api/client.ts');
  client.setUnauthorizedHandler(() => { invalidations++; token = null; version++; generation++; },
    () => { const captured = generation; return () => generation === captured; });
  return { ...load('src/api/asistente.ts'), calls, logs, invalidations: () => invalidations,
    changeSession: ({ sameVersion = false } = {}) => { generation++; if (!sameVersion) version++; },
    replaceHandler: () => client.setUnauthorizedHandler(() => { invalidations++; }),
  };
}
function response(status, body, retryAfter = null) {
  return { status, ok: status >= 200 && status < 300,
    headers: { get: name => name === 'Retry-After' ? retryAfter : null },
    text: async () => typeof body === 'string' ? body : JSON.stringify(body) };
}
const secret = 'SYNTHETIC_PRIVATE_ECHO';
for (const respuesta of ['{"pagina":1,"total":3}', '[{"id":"opaco"}]', '```json\n{"fecha":"2026-12-08"}\n```']) {
  test('respuesta estructurada no se muestra como texto natural', async () => {
    const f = setup(), pending = f.consultarAsistente('P', { pregunta: 'Pregunta' });
    f.calls[0].resolve(response(200, { respuesta }));
    await assert.rejects(pending, e => e.tipo === 'respuesta_invalida');
  });
}
test('conserva fechas legítimas en respuesta natural', async () => {
  const f = setup(), pending = f.consultarAsistente('P', { pregunta: '¿Cuándo vence?' });
  const respuesta = 'La tarea vence el 8 de diciembre de 2026.';
  f.calls[0].resolve(response(200, { respuesta }));
  assert.equal((await pending).respuesta, respuesta);
});
function safe(error, f) {
  assert.ok(![error.message, error.stack, JSON.stringify(error)].join(' ').includes(secret));
  assert.equal(error.cause, undefined);
  assert.equal(f.logs.length, 0);
}

test('POST exclusivo, Bearer global, JSON exacto y texto literal sin historial/identidad/extras', async () => {
  const f = setup(), signal = new AbortController().signal;
  assert.equal(f.calls.length, 0);
  const pending = f.consultarAsistente('Proyecto opaco/?', { pregunta: '  ¿Cómo vamos? 😀  ', historial: [secret], token: secret }, signal);
  const call = f.calls[0];
  assert.equal(call.url, 'https://synthetic.invalid/api/v1/proyectos/Proyecto%20opaco%2F%3F/asistente/consultas');
  assert.equal(call.options.method, 'POST');
  assert.equal(call.options.headers.Authorization, 'Bearer synthetic-bearer');
  assert.equal(call.options.headers['Content-Type'], 'application/json');
  assert.equal(call.options.headers['Cache-Control'], 'no-store');
  assert.equal(call.options.signal, signal);
  assert.equal(call.options.body, JSON.stringify({ pregunta: '  ¿Cómo vamos? 😀  ' }));
  const literal = '  <b>42.7%</b>\nSin estimación disponible.  ';
  call.resolve(response(200, { respuesta: literal }));
  assert.equal((await pending).respuesta, literal); assert.equal(f.calls.length, 1); assert.equal(f.logs.length, 0);
});
for (const pregunta of ['', ' \n\t', null, 42, 'x'.repeat(2001), '😀'.repeat(1001)]) {
  test(`validación sin transporte: ${typeof pregunta}/${pregunta?.length ?? 'none'}`, async () => {
    const f = setup(); await assert.rejects(f.consultarAsistente('P', { pregunta }), e => e.tipo === 'validacion');
    assert.equal(f.calls.length, 0);
  });
}
test('límite2000 UTF16 exacto permitido sin truncar', async () => {
  const f = setup(), pregunta = '😀'.repeat(1000), pending = f.consultarAsistente('P', { pregunta });
  assert.equal(JSON.parse(f.calls[0].options.body).pregunta, pregunta);
  f.calls[0].resolve(response(200, { respuesta: 'Texto' })); await pending;
});
for (const [status, tipo, message] of [
  [400, 'validacion', 'Argumentos no válidos'], [401, 'no_autenticado', 'Autenticación requerida'],
  [403, 'desactivado', 'Asistente desactivado'], [404, 'no_encontrado', 'Recurso no encontrado'],
  [500, 'interno', 'No se pudo completar la solicitud'], [503, 'no_disponible', 'Servicio no disponible'],
]) {
  for (const variant of ['negocio', 'validacion', 'no-json']) {
    test(`error${status} ${variant} sanitizado sin eco/reintentos`, async () => {
      const f = setup(), pending = f.consultarAsistente('P', { pregunta: secret });
      f.calls[0].resolve(response(status, variant === 'no-json' ? secret : {
        statusCode: 999, error: secret, message: variant === 'validacion' ? [secret] : secret, stack: secret,
      }));
      await assert.rejects(pending, e => {
        assert.equal(e.statusCode, status); assert.equal(e.tipo, tipo); assert.equal(e.message, message); safe(e, f); return true;
      });
      assert.equal(f.calls.length, 1); assert.equal(f.invalidations(), status === 401 ? 1 : 0);
    });
  }
}
for (const error of ['Too Many Requests', 'ThrottlerException']) {
  test(`429 ${error}: conserva Retry-After sin interpretar origen/cuota`, async () => {
    const f = setup(), pending = f.consultarAsistente('P', { pregunta: 'Consulta' });
    f.calls[0].resolve(response(429, { statusCode: 429, error, message: secret }, '86400'));
    await assert.rejects(pending, e => { safe(e, f); return e.tipo === 'limite' && e.retryAfterSeconds === 86400; });
    assert.equal(f.calls.length, 1); assert.equal(f.invalidations(), 0);
  });
}
for (const header of [null, '', '-1', '1.5', 'Infinity', '1e3', secret, '9007199254740992', 'Wed, 01 Jan 2030 00:00:00 GMT', '0', '60']) {
  test(`Retry-After validación delta-seconds: ${header}`, async () => {
    const f = setup(), pending = f.consultarAsistente('P', { pregunta: 'Consulta' });
    f.calls[0].resolve(response(429, {}, header));
    const expected = header === '0' ? 0 : header === '60' ? 60 : null;
    await assert.rejects(pending, e => { safe(e, f); return e.retryAfterSeconds === expected; });
  });
}
test('401 vigente invalida antes de leer body potencialmente bloqueado', async () => {
  const f = setup(), pending = f.consultarAsistente('P', { pregunta: 'Consulta' });
  f.calls[0].resolve({ ...response(401, {}), text: () => { throw Error('Must not read'); } });
  await assert.rejects(pending, e => e.tipo === 'no_autenticado'); assert.equal(f.invalidations(), 1);
});
for (const change of ['tokenVersion', 'generation', 'handler']) {
  test(`401 obsoleto no invalida sesión nueva: ${change}`, async () => {
    const f = setup(), pending = f.consultarAsistente('P', { pregunta: 'Consulta' });
    if (change === 'handler') f.replaceHandler(); else f.changeSession({ sameVersion: change === 'generation' });
    f.calls[0].resolve(response(401, { message: secret }));
    await assert.rejects(pending, e => e.tipo === 'no_autenticado'); assert.equal(f.invalidations(), 0);
  });
}
test('éxito de origen Auth obsoleto no devuelve contenido', async () => {
  const f = setup(), pending = f.consultarAsistente('P', { pregunta: 'Consulta' }); f.changeSession({ sameVersion: true });
  f.calls[0].resolve(response(200, { respuesta: secret }));
  await assert.rejects(pending, e => { safe(e, f); return e.tipo === 'sesion_cambiada'; });
});
test('AbortError seguro, sin retry ni invalidación', async () => {
  const f = setup(), pending = f.consultarAsistente('P', { pregunta: 'Consulta' });
  const error = new Error(secret); error.name = 'AbortError'; f.calls[0].reject(error);
  await assert.rejects(pending, e => { safe(e, f); return e.name === 'AbortError'; });
  assert.equal(f.calls.length, 1); assert.equal(f.invalidations(), 0);
});
test('fallo de red/resultado incierto nunca reintenta ni conserva causa', async () => {
  const f = setup(), pending = f.consultarAsistente('P', { pregunta: 'Consulta' }); f.calls[0].reject(new Error(secret));
  await assert.rejects(pending, e => { safe(e, f); return e.tipo === 'red'; }); assert.equal(f.calls.length, 1);
});
for (const body of [undefined, null, {}, [], { respuesta: '' }, { respuesta: '  ' }, { respuesta: 7 },
  { respuesta: 'Texto', resultados: secret }, { ok: true, datos: { respuesta: secret } }, secret]) {
  test(`éxito malformado descartado: ${JSON.stringify(body)}`, async () => {
    const f = setup(), pending = f.consultarAsistente('P', { pregunta: 'Consulta' });
    f.calls[0].resolve(response(200, body));
    await assert.rejects(pending, e => { safe(e, f); return e.tipo === 'respuesta_invalida'; }); assert.equal(f.calls.length, 1);
  });
}
test('404 de inexistente/ajeno/eliminado es indistinguible para consumidor', async () => {
  const outputs = [];
  for (const detail of ['inexistente', 'ajeno', 'eliminado']) {
    const f = setup(), pending = f.consultarAsistente('P', { pregunta: 'Consulta' });
    f.calls[0].resolve(response(404, { message: detail }));
    try { await pending; } catch (e) { outputs.push(JSON.stringify(e)); }
  }
  assert.equal(new Set(outputs).size, 1);
});
test('B1 histórico no usado por UI: integración activa exclusiva Groq y preview inerte', () => {
  function walk(dir) { return fs.readdirSync(dir, { withFileTypes: true }).flatMap(e => e.isDirectory()
    ? walk(path.join(dir, e.name)) : [path.join(dir, e.name)]); }
  const imports = walk('src').filter(f => /\.tsx?$/.test(f) && !f.endsWith(path.join('api', 'asistente.ts')))
    .filter(f => /(?:from\s*|require\s*\(|import\s*\()\s*['"][^'"]*\/asistente['"]/.test(fs.readFileSync(f, 'utf8')));
  assert.deepEqual(imports.sort(), [path.join('src', 'components', 'ChatComposer.tsx'), path.join('src', 'lib', 'ChatSubmission.ts')].sort());
  const screen = fs.readFileSync('src/screens/ChatScreen.tsx', 'utf8');
  const composer = fs.readFileSync('src/components/ChatDisabledComposer.tsx', 'utf8');
  assert.match(screen, /ChatComposer/);
  const active = fs.readFileSync('src/components/ChatComposer.tsx', 'utf8');
  assert.match(active, /consultarAsistenteGroq\(project, body, signal\)/);
  assert.doesNotMatch(active, /consultarAsistente\(/);
  assert.match(composer, /editable=\{false\}/); assert.match(composer, /disabled/);
  assert.doesNotMatch(composer, /onPress|onSubmitEditing/);
});
