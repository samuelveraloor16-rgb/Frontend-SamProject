const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');
const vm = require('node:vm');
function fixture() {
  const calls = [];
  class ApiRequestError extends Error { constructor(statusCode, error, mensajes, retryAfterSeconds = null) { super(mensajes.join(' ')); Object.assign(this, { statusCode, error, mensajes, retryAfterSeconds }); } }
  const api = { ApiRequestError, request: (url, options) => new Promise((resolve, reject) => calls.push({ url, options, resolve: (value, status = 200) => { options.onResponseStatus?.(status); resolve(value); }, reject })) };
  const exports = {};
  const code = ts.transpileModule(fs.readFileSync('src/api/asistenteUniversal.ts', 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText;
  vm.runInNewContext(code, { exports, require: name => { assert.equal(name, './client'); return api; }, Error, Number, Object, Array, encodeURIComponent });
  return { ...exports, calls, ApiRequestError };
}
const key = '11111111-1111-4111-8111-111111111111';
const response = { respuesta: 'Avance 42.7 %', conversacionId: key, turno: 1, consultaCobrada: true,
  contextoEfectivo: { alcance: { tipo: 'PROYECTO', id: 'p1' }, proyectos: [{ proyectoId: 'p1', espacioId: 'e1' }], completo: false, limiteProyectos: 20, instantaneasIndependientes: true, zonaHoraria: 'UTC' } };
test('POST contiene clave y vista exacta, conserva cifras y contexto literales', async () => {
  const f = fixture(), body = { pregunta: 'avance', vista: { tipo: 'PROYECTO', id: 'p1' } };
  const pending = f.consultarUniversal(key, body); assert.equal(f.calls.length, 1);
  assert.equal(f.calls[0].url, '/asistente/universal/consultas'); assert.equal(f.calls[0].options.headers['Idempotency-Key'], key);
  assert.equal(JSON.stringify(f.calls[0].options.body), JSON.stringify(body)); f.calls[0].resolve(response);
  assert.equal((await pending).respuesta, response.respuesta);
});
test('202 devuelve EN_CURSO sin reintento automático', async () => {
  const f = fixture(), pending = f.consultarUniversal(key, { pregunta: 'hola', vista: { tipo: 'INICIO' } });
  f.calls[0].resolve({ estado: 'EN_CURSO', reintentarConMismaClave: true }, 202); assert.equal((await pending).estado, 'EN_CURSO'); assert.equal(f.calls.length, 1);
});
test('200 y 202 no aceptan cuerpos intercambiados', async () => {
  const f = fixture(), body = { pregunta: 'hola', vista: { tipo: 'INICIO' } };
  const a = f.consultarUniversal(key, body); f.calls[0].resolve({ estado: 'EN_CURSO', reintentarConMismaClave: true }, 200);
  await assert.rejects(a, e => e.statusCode === 502);
  const b = f.consultarUniversal(key, body); f.calls[1].resolve(response, 202);
  await assert.rejects(b, e => e.statusCode === 502);
});
for (const [backendError, message, expected] of [
  ['Too Many Requests', 'Límite de consultas del asistente alcanzado', 'CuotaAsistente'],
  ['ThrottlerException', 'ThrottlerException: Too Many Requests', 'FrecuenciaAsistente'],
  ['Too Many Requests', 'secreto-sintetico', 'AsistenteError'],
]) test(`429 distingue ${expected} sin eco arbitrario`, async () => {
  const f = fixture(), pending = f.consultarUniversal(key, { pregunta: 'x', vista: { tipo: 'INICIO' } });
  f.calls[0].reject(new f.ApiRequestError(429, backendError, [message], 17));
  await assert.rejects(pending, e => e.error === expected && e.retryAfterSeconds === 17 && !JSON.stringify(e).includes('secreto-sintetico'));
});
test('entrada con campos extras o clave inválida se rechaza sin red', async () => {
  const f = fixture(); await assert.rejects(f.consultarUniversal('incorrecta', { pregunta: 'x', vista: { tipo: 'INICIO' } }));
  await assert.rejects(f.consultarUniversal(key, { pregunta: 'x', vista: { tipo: 'INICIO', id: 'extra' } })); assert.equal(f.calls.length, 0);
});
test('503 no refleja cuerpo y preserva código', async () => {
  const f = fixture(), pending = f.consultarUniversal(key, { pregunta: 'hola', vista: { tipo: 'MI_DIA' } });
  f.calls[0].reject(new f.ApiRequestError(503, 'secreto-sintetico', ['secreto-sintetico']));
  await assert.rejects(pending, e => e.statusCode === 503 && !JSON.stringify(e).includes('secreto-sintetico'));
});
test('consumo es literal del servidor y no se calcula saldo', async () => {
  const f = fixture(), pending = f.obtenerConsumoUniversal();
  const dto = { limite: 10, consumidas: 3, saldo: 6, zona: 'UTC', inicio: 'fecha', refillEn: 'fecha', retryAfterSegundos: 0 };
  f.calls[0].resolve(dto); assert.equal((await pending).saldo, 6);
});
test('historial rechaza conversación cruzada', async () => {
  const f = fixture(), pending = f.obtenerHistorialUniversal(key);
  f.calls[0].resolve({ conversacionId: 'otra', mensajes: [], meta: { tamanoPagina: 20, siguienteAntesDeTurno: null } });
  await assert.rejects(pending, e => e.statusCode === 502);
});
