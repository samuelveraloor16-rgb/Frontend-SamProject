const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const ts = require('typescript');

function fixture() {
  const cache = new Map(), calls = [];
  let active = true, consent = false, getFail = false, mutationFail = false, denied = 0, refresh = 0;
  let version = 'groq-aviso-v1.0', queryError = null;
  function load(file) {
    file = path.normalize(file);
    if (cache.has(file)) return cache.get(file);
    const exports = {};
    vm.runInNewContext(ts.transpileModule(fs.readFileSync(file, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText,
      { exports, Error, AbortController, setTimeout, clearTimeout, require: name => {
        if (name === './config') return { API_BASE_URL: 'https://fixture.invalid/api/v1' };
        if (name === './tokenStorage') return { getToken: () => 'fixture', getTokenVersion: () => 1 };
        return load(path.normalize(path.join(path.dirname(file), name + '.ts')));
      }, fetch: async (url, options) => {
        calls.push({ url, options });
        if (url.endsWith('/asistente/consentimiento')) {
          if (options.method === 'GET' && getFail) throw Error('private');
          if (options.method === 'POST') consent = true;
          if (options.method === 'DELETE') consent = false;
          if (options.method !== 'GET' && mutationFail) throw Error('private');
          return response(200, { version, aceptado: consent });
        }
        if (url.includes('/asistente/consultas')) return queryError || response(200, { respuesta: 'literal' });
        throw Error('unexpected');
      } });
    cache.set(file, exports); return exports;
  }
  const api = load('src/api/asistente.ts'), { ChatSubmission } = load('src/lib/ChatSubmission.ts');
  const messages = [], host = { preguntar: q => ({ context: { proyectoId: 'A' }, q }),
    respuesta: (_c, r) => { messages.push(r); return true; }, error: (_c, e) => { messages.push(e); return true; } };
  let sends = 0, send = async () => ({ respuesta: 'respuesta literal' });
  const make = () => new ChatSubmission({ host, current: () => active, authenticated: () => active,
    send: async (p, b) => { sends++; return send(p, b); }, getConsent: api.obtenerConsentimientoAsistente,
    accept: api.aceptarConsentimientoAsistente, withdraw: api.retirarConsentimientoAsistente,
    refresh: async () => { refresh++; }, denied: () => { denied++; }, received: () => {} });
  return { api, calls, make, messages, get: () => consent, set: x => { consent = x; },
    failGet: x => { getFail = x; }, failMutation: x => { mutationFail = x; },
    setSend: f => { send = f; }, setVersion: v => { version = v; }, queryError: r => { queryError = r; }, close: () => { active = false; }, stats: () => ({ sends, refresh, denied }) };
}
function response(status, data) { return { status, ok: status >= 200 && status < 300, headers: { get: () => null }, text: async () => JSON.stringify(data) }; }
test('envío local sin consentimiento; aceptación únicamente explícita desde lectura y sin consulta asociada', async () => {
  const f = fixture(), c = f.make();
  await c.enviarPregunta('una'); assert.equal(c.getSnapshot().phase, 'idle');
  assert.equal(f.calls.length, 0); assert.equal(f.stats().sends, 1); assert.equal(f.get(), false);
  c.leerAviso();
  c.noAceptar(); assert.equal(f.calls.length, 0); assert.equal(f.stats().sends, 1);
  c.leerAviso(); await c.aceptarAviso(); assert.equal(f.get(), true); assert.equal(f.stats().sends, 1);
  assert.deepEqual(JSON.parse(f.calls.find(x => x.options.method === 'POST').options.body), { version: 'groq-aviso-v1.0' });
  await c.enviarPregunta('otra'); assert.equal(f.stats().sends, 2); assert.equal(c.getSnapshot().phase, 'idle');
  assert.equal(f.calls.filter(x => x.options.method === 'POST').length, 1);
  assert.equal(f.stats().refresh, 2);
});
test('reabrir consulta servidor y retirar requiere confirmación', async () => {
  const f = fixture(); f.set(true); let c = f.make(); await c.refrescarConsentimiento(); assert.equal(c.getSnapshot().consent, true);
  c.dispose(); c = f.make(); await c.refrescarConsentimiento(); c.abrirRetiro(); c.noAceptar(); assert.equal(f.get(), true);
  c.abrirRetiro(); await c.confirmarRetiro(); assert.equal(f.get(), false); assert.match(c.getSnapshot().message, /no se revierten/);
  const del = f.calls.find(x => x.options.method === 'DELETE'); assert.equal(del.options.body, undefined);
  await c.enviarPregunta('consulta'); assert.equal(c.getSnapshot().phase, 'idle'); assert.equal(f.get(), false);
});
test('mutación incierta reconsulta sin enviar ni repetir automáticamente', async () => {
  const f = fixture(), c = f.make(); c.leerAviso(); f.failMutation(true);
  await c.aceptarAviso(); assert.equal(f.get(), true); assert.equal(f.stats().sends, 0);
  assert.equal(f.calls.filter(x => x.options.method === 'POST').length, 1); assert.equal(c.getSnapshot().consent, true);
});
test('fallo GET de privacidad no bloquea consulta local; aceptación tardía no envía', async () => {
  const f = fixture(), c = f.make(); f.failGet(true); await c.refrescarConsentimiento();
  assert.match(c.getSnapshot().message, /No se pudo verificar/);
  await c.enviarPregunta('x'); assert.equal(f.stats().sends, 1); assert.equal(f.get(), false);
  f.failGet(false); c.leerAviso();
  const p = c.aceptarAviso(); assert.equal(await c.aceptarAviso(), false); f.close(); await p; assert.equal(f.stats().sends, 1);
});
test('403 consentimiento no revoca proyecto y consumo se relee tras error', async () => {
  const f = fixture(); f.set(true); const c = f.make();
  f.setSend(async () => { throw new f.api.AsistenteRequestError('consentimiento', 403, 'Forbidden', 'Consentimiento del asistente requerido'); });
  await c.enviarPregunta('x'); assert.equal(f.stats().denied, 0); assert.equal(f.stats().refresh, 1);
  assert.match(c.getSnapshot().message, /proveedor.*consentimiento vigente.*Configuración/i);
  assert.equal(f.calls.length, 0); assert.equal(c.getSnapshot().phase, 'idle');
});
test('versión desconocida y usuario nuevo no heredan aceptación', async () => {
  const f = fixture(), c = f.make(); f.set(true); f.setVersion('otra-version');
  await c.refrescarConsentimiento(); assert.equal(f.stats().sends, 0); assert.equal(c.getSnapshot().consent, null);
  assert.equal(f.calls.filter(x => x.options.method === 'POST').length, 0);
  const other = fixture(), d = other.make(); await d.enviarPregunta('x'); assert.equal(d.getSnapshot().phase, 'idle');
  assert.equal(other.get(), false); assert.equal(other.stats().sends, 1);
});
test('JSON HTTP de consulta y errores 403/400 se normalizan sin revelar cuerpos', async () => {
  const f = fixture();
  assert.equal((await f.api.consultarAsistenteGroq('A', { pregunta: 'x' })).respuesta, 'literal');
  assert.deepEqual(JSON.parse(f.calls.at(-1).options.body), { pregunta: 'x' });
  f.queryError(response(403, { statusCode: 403, message: 'Consentimiento del asistente requerido', error: 'Forbidden' }));
  await assert.rejects(f.api.consultarAsistenteGroq('A', { pregunta: 'x' }), e => e.tipo === 'consentimiento');
  f.queryError(response(403, { statusCode: 403, message: 'Asistente desactivado', error: 'Forbidden' }));
  await assert.rejects(f.api.consultarAsistenteGroq('A', { pregunta: 'x' }), e => e.tipo === 'desactivado');
  f.queryError(response(400, { statusCode: 400, message: ['secreto'], error: 'Bad Request' }));
  await assert.rejects(f.api.consultarAsistenteGroq('A', { pregunta: 'x' }), e => e.tipo === 'validacion' && !e.message.includes('secreto'));
});
test('aviso íntegro sustituye exclusivamente las frases contractuales', () => {
  const source = fs.readFileSync('../docs/orquestacion/CONTRATO_API.md', 'utf8');
  const expected = source.split('\n').filter(x => x.startsWith('> Al aceptar esta consulta,') || x.startsWith('> El usuario administrador comunicó ZDR') || x.startsWith('> Puedes no aceptar o dejar de enviar')).map(x => x.slice(2).trimEnd().replace('Al aceptar esta consulta', 'Al aceptar este aviso').replace('Cada envío requiere aceptación de esta versión', 'Tu aceptación de esta versión se conserva hasta que la retires o cambie la versión'));
  const sourceAviso = fs.readFileSync('src/lib/avisoGroq.ts', 'utf8');
  for (const p of expected) assert.ok(sourceAviso.includes(p)); assert.equal(expected.length, 3);
});
