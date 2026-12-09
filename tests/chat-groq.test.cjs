const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');

function fixture() {
  const modules = new Map(), calls = [];
  let user = 'u', generation = 1, tokenVersion = 1, token = 'synthetic-jwt', invalidations = 0;
  const listeners = new Set();
  const auth = {
    capturarSesion: () => user ? { usuarioId: user, generation, tokenVersion } : null,
    esSesionActual: s => !!s && !!user && s.usuarioId === user && s.generation === generation && s.tokenVersion === tokenVersion,
    subscribeSesion: fn => { listeners.add(fn); return () => listeners.delete(fn); },
  };
  function change(next = null) { user = next; generation++; tokenVersion++; token = next ? 'new-synthetic' : null; listeners.forEach(fn => fn()); }
  function load(file) {
    file = path.normalize(file);
    if (modules.has(file)) return modules.get(file);
    const exports = {};
    vm.runInNewContext(ts.transpileModule(fs.readFileSync(file, 'utf8'), {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
    }).outputText, { exports, Error, AbortController, setTimeout, clearTimeout,
      fetch: (url, options) => new Promise((resolve, reject) => calls.push({ url, options, resolve, reject })),
      require: name => {
        if (name === './config') return { API_BASE_URL: 'https://fixture.invalid/api/v1' };
        if (name === './tokenStorage') return { getToken: () => token, getTokenVersion: () => tokenVersion };
        assert.ok(name.startsWith('.')); return load(path.join(path.dirname(file), name + '.ts'));
      },
    });
    modules.set(file, exports); return exports;
  }
  const api = load('src/api/asistente.ts'), client = load('src/api/client.ts');
  client.setUnauthorizedHandler(() => { invalidations++; change(); }, () => {
    const s = auth.capturarSesion(); return () => auth.esSesionActual(s);
  });
  const { ChatHost } = load('src/lib/ChatHost.ts');
  const { ChatSubmission, conPlazoAsistente } = load('src/lib/ChatSubmission.ts');
  const host = new ChatHost(auth);
  function open(project = 'A') {
    const ticket = host.abrirChat(project); assert.ok(ticket);
    assert.equal(host.confirmarAcceso(ticket, auth.capturarSesion()), true);
  }
  open();
  const stamp = auth.capturarSesion(), state = host.getSnapshot();
  let refreshes = 0, received = 0, denied = [], refreshFails = false;
  let consent = false;
  const consentDeps = { getConsent: async () => ({ version: 'groq-aviso-v1.0', aceptado: consent }),
    accept: async () => ({ version: 'groq-aviso-v1.0', aceptado: consent = true }),
    withdraw: async () => ({ version: 'groq-aviso-v1.0', aceptado: consent = false }) };
  const controller = new ChatSubmission({ host,
    current: () => auth.esSesionActual(stamp) && host.getSnapshot().session === state.session && host.getSnapshot().context?.proyectoId === state.context.proyectoId,
    authenticated: () => auth.esSesionActual(stamp),
    send: (project, body) => api.consultarAsistenteGroq(project, body),
    ...consentDeps,
    refresh: async () => { refreshes++; if (refreshFails) throw Error('GET unavailable'); },
    received: () => { received++; }, denied: status => { denied.push(status); host.notificarRevocacion(); },
  });
  return { api, host, controller, consentDeps, conPlazoAsistente, calls, load, open, change,
    refreshFails: () => { refreshFails = true; },
    stats: () => ({ refreshes, received, denied, invalidations }) };
}
function response(status, data, retry = null) {
  return { status, ok: status >= 200 && status < 300, headers: { get: () => retry }, text: async () => JSON.stringify(data) };
}
const tick = () => new Promise(r => setImmediate(r));
const consumption = () => ({ version: 'groq-por-llamada-v2', unidad: 'tokens_proveedor', diaUTC: '2026-12-08',
  refillEn: '2026-12-09T00:00:00.000Z', proveedorActivo: true, invocacionDisponible: true, motivo: 'ADMISION_LOCAL_POSIBLE',
  politicaComercialRatificada: false, consultas: { limite: 10, consumidas: 1, saldoEfectivo: 7 },
  tokens: { limiteUsuarioDia: 20000, cargadosOReservados: 1383, realesConfirmados: 1383, totalReal: 1383, incertidumbre: false, pendientesOInciertas: 0 },
  porInvocacion: { maxProviderRoundtrips: 3, deadlineMs: 15000, inputPorLlamada: 2150, outputPorLlamada: 500,
    inputPorConsulta: 6450, outputPorConsulta: 1500, reservaMinimaAdmision: 2650, saldoEsAdmisionInicial: true } });

test('aviso canónico: tres párrafos idénticos al contrato vigente', () => {
  const f = fixture(), { avisoGroq } = f.load('src/lib/avisoGroq.ts');
  const doc = fs.readFileSync('../docs/orquestacion/CONTRATO_API.md', 'utf8');
  const paragraphs = doc.split('\n').filter(x => x.startsWith('> Al aceptar esta consulta,') || x.startsWith('> El usuario administrador comunicó ZDR') || x.startsWith('> Puedes no aceptar o dejar de enviar')).map(x => x.slice(2).trimEnd().replace('Al aceptar esta consulta', 'Al aceptar este aviso').replace('Cada envío requiere aceptación de esta versión', 'Tu aceptación de esta versión se conserva hasta que la retires o cambie la versión'));
  assert.deepEqual(Array.from(avisoGroq), paragraphs); assert.equal(paragraphs.length, 3);
});
test('consentimiento explícito persistente; JWT actual, body exacto sin historial, texto literal', async () => {
  const f = fixture(); assert.equal(f.calls.length, 0);
  assert.equal(await f.controller.abrirAviso('  ¿Cómo vamos? 😀  '), true);
  assert.equal(f.calls.length, 0);
  const p = f.controller.aceptarYEnviar(); await tick(); const c = f.calls[0];
  assert.equal(c.url, 'https://fixture.invalid/api/v1/proyectos/A/asistente/consultas');
  assert.equal(c.options.headers.Authorization, 'Bearer synthetic-jwt');
  assert.deepEqual(JSON.parse(c.options.body), { pregunta: '  ¿Cómo vamos? 😀  ' });
  const literal = 'Parcial: 5 filas. <b>42.7%</b>\nCOBERTURA_NO_ACREDITADA; no se puede estimar.';
  c.resolve(response(200, { respuesta: literal })); await p;
  assert.equal(f.host.getSnapshot().messages[1].texto, literal);
  assert.deepEqual(f.stats(), { refreshes: 1, received: 1, denied: [], invalidations: 0 });
  assert.equal(await f.controller.aceptarYEnviar(), false); assert.equal(f.calls.length, 1);
});
for (const decision of ['No aceptar', 'Android back', 'revocar antes de aceptar']) {
  test(`${decision} no transporta ni consume y permite nuevo aviso sin aceptación heredada`, async () => {
    const f = fixture(); await f.controller.abrirAviso('borrador sin cambiar');
    f.controller.noAceptar(); assert.equal(await f.controller.aceptarYEnviar(), false);
    assert.equal(f.calls.length, 0); assert.equal(f.host.getSnapshot().messages.length, 0);
    assert.equal(await f.controller.abrirAviso('borrador sin cambiar'), true); assert.equal(f.calls.length, 0);
  });
}
test('cerrojo síncrono: doble submit y doble confirmación, incluso antes de microtasks', async () => {
  const f = fixture(); assert.equal(await f.controller.abrirAviso('uno'), true);
  assert.equal(await f.controller.abrirAviso('dos'), false);
  const p = f.controller.aceptarYEnviar();
  assert.equal(await f.controller.aceptarYEnviar(), false);
  assert.equal(await f.controller.abrirAviso('tres'), false); await tick(); assert.equal(f.calls.length, 1);
  assert.equal(f.controller.noAceptar(), false);
  f.calls[0].resolve(response(200, { respuesta: 'real fixture' })); await p;
  assert.equal(f.controller.getSnapshot().phase, 'idle');
});
for (const question of ['', '   ', 'x'.repeat(2001), '😀'.repeat(1001)]) {
  test(`validación local sin truncar/egreso (${question.length}UTF16)`, async () => {
    const f = fixture(); assert.equal(await f.controller.abrirAviso(question), false); assert.equal(f.calls.length, 0);
  });
}
test('límite exacto 2000 UTF16 preservado', async () => {
  const f = fixture(), q = '😀'.repeat(1000); await f.controller.abrirAviso(q);
  const p = f.controller.aceptarYEnviar(); await tick(); assert.equal(JSON.parse(f.calls[0].options.body).pregunta, q);
  f.calls[0].resolve(response(200, { respuesta: 'Literal' })); await p;
});
for (const block of [undefined, { version: 'vieja', acepto: true }, { version: 'groq-aviso-v1.0', acepto: false }]) {
  test(`body legado no concede ni se transmite ${JSON.stringify(block)}`, async () => {
    const f = fixture(); const p = f.api.consultarAsistenteGroq('A', { pregunta: 'una', aceptacion: block });
    assert.deepEqual(JSON.parse(f.calls[0].options.body), { pregunta: 'una' });
    f.calls[0].resolve(response(403, { statusCode: 403, message: 'Consentimiento del asistente requerido', error: 'Forbidden' }));
    await assert.rejects(p, e => e.tipo === 'consentimiento');
  });
}
for (const status of [400, 401, 403, 404, 429, 500, 503]) {
  test(`POST ${status}: error saneado, refresh después de cada intento, sin retry`, async () => {
    const f = fixture(); await f.controller.abrirAviso('consulta'); const p = f.controller.aceptarYEnviar(); await tick();
    f.calls[0].resolve(response(status, { statusCode: status, message: 'SECRET_BACKEND_STACK', error: 'SECRET_BACKEND_STACK' }, status === 429 ? '75' : null)); await p;
    assert.equal(f.calls.length, 1); assert.equal(f.stats().refreshes, status === 401 ? 0 : 1);
    assert.equal(f.stats().invalidations, status === 401 ? 1 : 0);
    assert.ok(!JSON.stringify(f.host.getSnapshot().messages).includes('SECRET_BACKEND_STACK'));
    if ([401, 403, 404].includes(status)) assert.equal(f.host.getSnapshot().context, null);
    if (status === 429) { assert.equal(f.controller.getSnapshot().waitSeconds, 75); assert.match(f.host.getSnapshot().messages.at(-1).texto, /cuota, frecuencia/); }
    if (status === 503) assert.match(f.host.getSnapshot().messages.at(-1).texto, /puede haber consumido cuota/);
  });
}
test('Retry-After de throttling compartido impide nuevos envíos explícitos', async () => {
  const f = fixture(); await f.controller.abrirAviso('primera');
  const p = f.controller.aceptarYEnviar(); await tick();
  f.calls[0].resolve(response(429, { error: 'ThrottlerException' }, '75')); await p;
  assert.equal(await f.controller.abrirAviso('segunda'), false);
  assert.equal(f.calls.length, 1);
  assert.ok(f.controller.getSnapshot().waitSeconds > 0);
});
test('429 de negocio ambiguo no bloquea consultas locales por Retry-After remoto posible', async () => {
  const f = fixture(); await f.controller.abrirAviso('primera');
  const p = f.controller.aceptarYEnviar(); await tick();
  f.calls[0].resolve(response(429, { error: 'Too Many Requests' }, '75')); await p;
  const next = f.controller.abrirAviso('segunda'); await tick();
  assert.equal(f.calls.length, 2);
  f.calls[1].resolve(response(200, { respuesta: 'Respuesta local.' })); await next;
});
for (const event of ['proyecto', 'ABA', 'blur', 'logout', 'cuenta']) {
  test(`${event} durante POST descarta callbacks y no hereda historial ni aceptación`, async () => {
    const f = fixture(); await f.controller.abrirAviso('privado'); const p = f.controller.aceptarYEnviar(); await tick();
    if (event === 'proyecto') f.open('B');
    if (event === 'ABA') { f.open('B'); f.open('A'); }
    if (event === 'blur') { f.controller.dispose(); f.host.cerrarChat(); f.open(); }
    if (event === 'logout') f.change();
    if (event === 'cuenta') { f.change('v'); f.open(); }
    f.calls[0].resolve(response(200, { respuesta: 'privado tardío' })); await p;
    assert.equal(f.host.getSnapshot().messages.length, 0); assert.equal(f.stats().received, 0);
    assert.equal(f.stats().refreshes, ['logout', 'cuenta'].includes(event) ? 0 : 1);
    assert.equal(await f.controller.aceptarYEnviar(), false);
  });
}
for (const event of ['cerrar', 'logout', 'proyecto']) {
  test(`${event} durante aviso impide POST posterior`, async () => {
    const f = fixture(); await f.controller.abrirAviso('privado');
    if (event === 'cerrar') { f.controller.dispose(); f.host.cerrarChat(); }
    if (event === 'logout') f.change();
    if (event === 'proyecto') f.open('B');
    assert.equal(await f.controller.aceptarYEnviar(), false); assert.equal(f.calls.length, 0);
  });
}
test('GET posterior falla: la respuesta y mensajes previos permanecen', async () => {
  const f = fixture(); f.refreshFails(); await f.controller.abrirAviso('una'); const p = f.controller.aceptarYEnviar(); await tick();
  f.calls[0].resolve(response(200, { respuesta: 'Respuesta conservada.' })); await p;
  assert.equal(f.host.getSnapshot().messages[1].texto, 'Respuesta conservada.');
  const p2 = f.controller.abrirAviso('dos'); await tick(); f.calls[1].resolve(response(503, {})); await p2;
  assert.equal(f.host.getSnapshot().messages[1].texto, 'Respuesta conservada.'); assert.equal(f.stats().refreshes, 2);
});
test('red falla: conserva borrador/turnos, refresh y nunca replay', async () => {
  const f = fixture(); await f.controller.abrirAviso('consulta'); const p = f.controller.aceptarYEnviar(); await tick();
  f.calls[0].reject(Error('SECRET')); await p;
  assert.match(f.host.getSnapshot().messages[1].texto, /no se reenviará automáticamente/);
  assert.equal(f.calls.length, 1); assert.equal(f.stats().refreshes, 1);
});
test('plazo real aborta best-effort, sin retry ni callback tardío', async () => {
  const f = fixture(); let calls = 0, signal, resolve;
  const timeout = f.conPlazoAsistente(s => { signal = s; calls++; return new Promise(r => { resolve = r; }); }, 1);
  await assert.rejects(timeout, /no confirmada/); assert.equal(signal.aborted, true); assert.equal(calls, 1);
  resolve({ respuesta: 'tardía' }); await new Promise(r => setImmediate(r)); assert.equal(calls, 1);
});
test('timeout del POST también refresca consumo y no reintenta', async () => {
  const f = fixture(), { ChatSubmission } = f.load('src/lib/ChatSubmission.ts'); let refreshed = 0;
  const c = new ChatSubmission({ host: f.host, current: () => true, authenticated: () => true,
    ...f.consentDeps, send: () => f.conPlazoAsistente(() => new Promise(() => {}), 1), refresh: async () => { refreshed++; }, denied: () => {}, received: () => {} });
  await c.abrirAviso('consulta'); await c.aceptarYEnviar();
  assert.equal(refreshed, 1); assert.match(f.host.getSnapshot().messages[1].texto, /puede haber consumido cuota/);
});
test('GET propio v2 exacto sin query/body; saldo y tokens no recalculados', async () => {
  const f = fixture(), p = f.api.obtenerConsumoAsistente(), c = f.calls[0], dto = consumption();
  assert.equal(c.url, 'https://fixture.invalid/api/v1/asistente/consumo'); assert.equal(c.options.method, 'GET');
  assert.equal(c.options.body, undefined); assert.equal(c.options.headers.Authorization, 'Bearer synthetic-jwt');
  c.resolve(response(200, dto)); assert.deepEqual(JSON.parse(JSON.stringify(await p)), dto);
});
test('DTO extendido conserva razones desconocidas sin inferir valores', async () => {
  const f = fixture(), dto = consumption();
  dto.disponibilidad = { alcance: 'ADMISION_NO_AUTORIZACION', local: { saldoConsultas: 6, admisiblePorCuota: true },
    remota: { admisible: false, motivos: ['CUARENTENA', 'FUTURO'] } };
  const p = f.api.obtenerConsumoAsistente(); f.calls[0].resolve(response(200, dto));
  const got = await p; assert.equal(got.disponibilidad.local.saldoConsultas, 6);
  assert.deepEqual(Array.from(got.disponibilidad.remota.motivos), ['CUARENTENA', 'FUTURO']);
});
test('extensión malformada se descarta sin perder el consumo histórico', async () => {
  const f = fixture(), dto = consumption(); dto.disponibilidad = { local: { saldoConsultas: 0 } };
  const p = f.api.obtenerConsumoAsistente(); f.calls[0].resolve(response(200, dto));
  const got = await p; assert.equal(got.disponibilidad, undefined); assert.equal(got.consultas.consumidas, 1);
});
test('DTO legacy preservado sin suponer campos v2', async () => {
  const f = fixture(), dto = consumption(); dto.version = 'local-freemium-v1';
  delete dto.tokens.pendientesOInciertas; delete dto.porInvocacion.reservaMinimaAdmision; delete dto.porInvocacion.saldoEsAdmisionInicial;
  const p = f.api.obtenerConsumoAsistente(); f.calls[0].resolve(response(200, dto)); assert.equal((await p).version, 'local-freemium-v1');
});
for (const mutation of [v => { delete v.tokens.pendientesOInciertas; }, v => { v.consultas.saldoEfectivo = -1; },
  v => { v.porInvocacion.saldoEsAdmisionInicial = false; }, v => { v.version = 'futura'; }, v => { v.motivo = 'HEALTHY_GROQ'; }]) {
  test('DTO desconocido/malformado no fabrica contador cero ni defaults', async () => {
    const f = fixture(), dto = consumption(); mutation(dto); const p = f.api.obtenerConsumoAsistente();
    f.calls[0].resolve(response(200, dto)); await assert.rejects(p, e => e.tipo === 'respuesta_invalida');
  });
}
test('GET incierto conserva null y no lo convierte a cero', async () => {
  const f = fixture(), dto = consumption(); dto.tokens.totalReal = null; dto.tokens.incertidumbre = true; dto.tokens.pendientesOInciertas = 1;
  const p = f.api.obtenerConsumoAsistente(); f.calls[0].resolve(response(200, dto)); const v = await p;
  assert.equal(v.tokens.totalReal, null); assert.equal(v.tokens.incertidumbre, true);
});
test('GET 503 no expone cuerpo crudo ni hace retry', async () => {
  const f = fixture(), p = f.api.obtenerConsumoAsistente(); f.calls[0].resolve(response(503, { message: 'SECRET' }));
  await assert.rejects(p, e => e.tipo === 'no_disponible' && !e.message.includes('SECRET')); assert.equal(f.calls.length, 1);
});
for (const result of [200, 400, 429, 503, 'timeout', 'red']) {
  test(`cableado HTTP POST→GET auténtico del cliente con fixture ${result}`, async () => {
    const f = fixture(), { ChatSubmission } = f.load('src/lib/ChatSubmission.ts');
    let notifyGet;
    const getStarted = new Promise(resolve => { notifyGet = resolve; });
    const controller = new ChatSubmission({ host: f.host, current: () => true, authenticated: () => true,
      getConsent: f.api.obtenerConsentimientoAsistente, accept: f.api.aceptarConsentimientoAsistente,
      withdraw: f.api.retirarConsentimientoAsistente,
      send: (project, body) => result === 'timeout'
        ? f.conPlazoAsistente(signal => f.api.consultarAsistenteGroq(project, body, signal), 1)
        : f.api.consultarAsistenteGroq(project, body),
      refresh: () => { const p = f.api.obtenerConsumoAsistente(); notifyGet(); return p; },
      received: () => {}, denied: () => {} });
    const p = controller.abrirAviso('autocontenida');
    assert.equal(f.calls[0].options.method, 'GET');
    assert.match(f.calls[0].url, /\/asistente\/consentimiento$/);
    f.calls[0].resolve(response(200, { version: 'groq-aviso-v1.0', aceptado: true })); await tick();
    assert.match(f.calls[1].url, /\/asistente\/consultas$/);
    if (result === 'red') f.calls[1].reject(Error('network'));
    else if (result !== 'timeout') f.calls[1].resolve(response(result, result === 200 ? { respuesta: 'Parcial literal.' } : { message: 'safe' }));
    await getStarted;
    assert.equal(f.calls.length, 3); assert.equal(f.calls[1].options.method, 'POST'); assert.equal(f.calls[2].options.method, 'GET');
    assert.deepEqual(JSON.parse(f.calls[1].options.body), { pregunta: 'autocontenida' });
    assert.equal(f.calls[2].url, 'https://fixture.invalid/api/v1/asistente/consumo');
    assert.equal(f.calls[2].options.headers.Authorization, 'Bearer synthetic-jwt');
    f.calls[2].resolve(response(200, consumption())); await p; assert.equal(f.calls.length, 3);
    if (result === 200) assert.equal(f.host.getSnapshot().messages[1].texto, 'Parcial literal.');
  });
}
for (const action of ['POST', 'DELETE']) {
  test(`timeout ${action} consentimiento: GET posterior, sin retry ni envío, respuesta tardía ignorada`, async () => {
    const f = fixture(), { ChatSubmission } = f.load('src/lib/ChatSubmission.ts');
    const controller = new ChatSubmission({ host: f.host, current: () => true, authenticated: () => true,
      getConsent: f.api.obtenerConsentimientoAsistente,
      accept: () => f.conPlazoAsistente(f.api.aceptarConsentimientoAsistente, 5),
      withdraw: () => f.conPlazoAsistente(f.api.retirarConsentimientoAsistente, 5),
      send: f.api.consultarAsistenteGroq, refresh: async () => {}, denied: () => {}, received: () => {} });
    if (action === 'POST') {
      const opening = controller.abrirAviso('consulta');
      f.calls[0].resolve(response(200, { version: 'groq-aviso-v1.0', aceptado: false })); await opening;
    } else controller.abrirRetiro();
    const p = action === 'POST' ? controller.aceptarYEnviar() : controller.confirmarRetiro();
    const mutation = f.calls.at(-1);
    assert.equal(mutation.options.method, action);
    if (action === 'POST') { assert.deepEqual(JSON.parse(mutation.options.body), { version: 'groq-aviso-v1.0' }); assert.equal(await controller.aceptarYEnviar(), false); }
    else { assert.equal(mutation.options.body, undefined); await controller.confirmarRetiro(); }
    await new Promise(r => setTimeout(r, 15));
    assert.equal(mutation.options.signal.aborted, true);
    const read = f.calls.at(-1); assert.equal(read.options.method, 'GET'); assert.match(read.url, /\/asistente\/consentimiento$/);
    read.resolve(response(200, { version: 'groq-aviso-v1.0', aceptado: action === 'POST' })); await p;
    mutation.resolve(response(200, { version: 'groq-aviso-v1.0', aceptado: action !== 'POST' })); await tick();
    assert.equal(controller.getSnapshot().consent, action === 'POST');
    assert.equal(f.calls.filter(c => c.options.method === action).length, 1);
    assert.equal(f.calls.some(c => c.url.endsWith('/asistente/consultas')), false);
  });
  test(`cambio de contexto durante timeout ${action} no consulta ni adopta otra sesión`, async () => {
    const f = fixture(), { ChatSubmission } = f.load('src/lib/ChatSubmission.ts');
    let current = true;
    const controller = new ChatSubmission({ host: f.host, current: () => current, authenticated: () => current,
      getConsent: f.api.obtenerConsentimientoAsistente,
      accept: () => f.conPlazoAsistente(f.api.aceptarConsentimientoAsistente, 5),
      withdraw: () => f.conPlazoAsistente(f.api.retirarConsentimientoAsistente, 5),
      send: f.api.consultarAsistenteGroq, refresh: async () => {}, denied: () => {}, received: () => {} });
    if (action === 'POST') {
      const opening = controller.abrirAviso('consulta');
      f.calls[0].resolve(response(200, { version: 'groq-aviso-v1.0', aceptado: false })); await opening;
    } else controller.abrirRetiro();
    const p = action === 'POST' ? controller.aceptarYEnviar() : controller.confirmarRetiro();
    const mutation = f.calls.at(-1), before = f.calls.length;
    current = false; f.change('otro');
    await p; assert.equal(f.calls.length, before);
    mutation.resolve(response(200, { version: 'groq-aviso-v1.0', aceptado: true })); await tick();
    assert.equal(f.calls.length, before); assert.equal(f.host.getSnapshot().messages.length, 0);
  });
}
