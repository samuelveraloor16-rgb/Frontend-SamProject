const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');
const vm = require('node:vm');
const flush = () => new Promise(resolve => setImmediate(resolve));
function setup(providedStore, historyOverride, fakeTimeout = false) {
  let current = true, keys = 0;
  let timeoutCallback = null;
  const requests = [], consumption = [];
  class ApiRequestError extends Error { constructor(statusCode, error = 'Error', message = 'error') { super(message); Object.assign(this, { statusCode, error }); } }
  class IntentStorageError extends Error { constructor(motivo) { super('storage'); this.motivo = motivo; } }
  const exports = {};
  const code = ts.transpileModule(fs.readFileSync('src/lib/ChatSubmission.ts', 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText;
  vm.runInNewContext(code, { exports, require: name => name === '../api/client' ? { ApiRequestError } : name === './UniversalIntentStore' ? { IntentStorageError } : { AsistenteRequestError: ApiRequestError },
    Error, Number, Object, Array, AbortController,
    setTimeout: fakeTimeout ? fn => { timeoutCallback = fn; return 1; } : setTimeout,
    clearTimeout: fakeTimeout ? () => { timeoutCallback = null; } : clearTimeout });
  let saved = null;
  const almacen = providedStore || { leer: async () => saved, leerCheckpoint: async () => null, guardar: async value => { saved = value; }, resolver: async () => { saved = null; }, confirmar: async () => { saved = null; } };
  const controller = new exports.ChatUniversalSubmission({ vigente: () => current, usuarioId: 'test', almacen, clave: () => `key-${++keys}`,
    enviar: (key, body, signal) => new Promise((resolve, reject) => requests.push({ key, body: JSON.stringify(body), signal, resolve, reject })),
    historial: historyOverride || (async id => ({ conversacionId: id, mensajes: [{ pregunta: 'previa', resultado: result }], meta: { tamanoPagina: 20, siguienteAntesDeTurno: null } })),
    consumo: () => new Promise((resolve, reject) => consumption.push({ resolve, reject })) });
  return { controller, ready: controller.iniciar(), requests, consumption, ApiRequestError, IntentStorageError, timeout: () => timeoutCallback?.(), end: () => { current = false; controller.dispose(); }, keys: () => keys };
}
const result = { respuesta: '50 %', conversacionId: 'id-servidor', turno: 1, consultaCobrada: true,
  contextoEfectivo: { alcance: { tipo: 'INICIO' }, proyectos: [], completo: true, limiteProyectos: 20, instantaneasIndependientes: true, zonaHoraria: 'UTC' } };
test('202 conserva clave y payload ante navegación y doble toque', async () => {
  const f = setup(), vista = { tipo: 'PROYECTO', id: 'p1' }; await f.ready;
  const p = f.controller.preguntar('avance', vista); vista.id = 'p2'; await flush();
  assert.equal(await f.controller.preguntar('otra', { tipo: 'INICIO' }), false);
  f.requests[0].resolve({ estado: 'EN_CURSO', reintentarConMismaClave: true }); await p;
  const retry = f.controller.reintentar(); assert.equal(f.requests[1].key, f.requests[0].key); assert.equal(f.requests[1].body, f.requests[0].body);
  f.requests[1].resolve(result); await retry; assert.equal(f.keys(), 1); assert.equal(f.controller.getSnapshot().turno, 1);
});
test('503 y 429 posterior mantienen intención incierta', async () => {
  const f = setup(); await f.ready; const p = f.controller.preguntar('avance', { tipo: 'INICIO' }); await flush();
  f.requests[0].reject(new f.ApiRequestError(503)); await p;
  const retry = f.controller.reintentar(); f.requests[1].reject(new f.ApiRequestError(429)); await retry;
  assert.equal(f.controller.getSnapshot().pendiente, true); assert.equal(f.keys(), 1);
  const retry2 = f.controller.reintentar(); assert.equal(f.requests[2].key, f.requests[0].key); f.requests[2].resolve(result); await retry2;
});
test('timeout aborta, conserva payload y no aplica respuesta tardía', async () => {
  const f = setup(undefined, undefined, true); await f.ready;
  const p = f.controller.preguntar('avance', { tipo: 'PROYECTO', id: 'p1' }); await flush();
  const original = f.requests[0]; f.timeout(); await p; assert.equal(original.signal.aborted, true);
  original.resolve(result); await flush(); assert.equal(f.controller.getSnapshot().mensajes.length, 0);
  const retry = f.controller.reintentar(); assert.equal(f.requests[1].key, original.key); assert.equal(f.requests[1].body, original.body);
  f.requests[1].resolve(result); await retry; assert.equal(f.keys(), 1);
});
test('la siguiente intención usa vista nueva y revisión servidor', async () => {
  const f = setup(); await f.ready; const first = f.controller.preguntar('avance', { tipo: 'INICIO' }); await flush(); f.requests[0].resolve(result); await first;
  const second = f.controller.preguntar('y ahora', { tipo: 'TAREA', id: 't1' }); await flush();
  const body = JSON.parse(f.requests[1].body); assert.equal(body.conversacionId, 'id-servidor'); assert.equal(body.turnoAnterior, 1); assert.equal(body.vista.tipo, 'TAREA'); assert.equal(f.keys(), 2);
  f.requests[1].resolve({ ...result, turno: 2 }); await second;
});
test('logout descarta respuesta tardía', async () => {
  const f = setup(); await f.ready; const p = f.controller.preguntar('avance', { tipo: 'MI_DIA' }); await flush(); f.end(); assert.equal(f.requests[0].signal.aborted, true);
  f.requests[0].resolve(result); await p; assert.equal(f.controller.getSnapshot().mensajes.length, 0);
});
test('403 descarta historial y no entrega texto', async () => {
  const f = setup(); await f.ready; const p = f.controller.preguntar('avance', { tipo: 'INICIO' }); await flush(); f.requests[0].resolve(result); await p;
  const second = f.controller.preguntar('otra', { tipo: 'ESPACIO', id: 'e1' }); await flush(); f.requests[1].reject(new f.ApiRequestError(403)); await second;
  assert.equal(f.controller.getSnapshot().mensajes.length, 0); assert.equal(f.controller.getSnapshot().conversacionId, null);
});
test('409 bloquea nueva clave y permite comprobar historial sin reenviar', async () => {
  const f = setup(); await f.ready; const p = f.controller.preguntar('primera', { tipo: 'INICIO' }); await flush(); f.requests[0].resolve(result); await p;
  const next = f.controller.preguntar('otra', { tipo: 'PROYECTO', id: 'p1' }); await flush(); f.requests[1].reject(new f.ApiRequestError(409)); await next;
  await f.controller.recuperarHistorial(); assert.equal(f.controller.getSnapshot().conflicto, true);
  assert.equal(await f.controller.preguntar('nueva', { tipo: 'INICIO' }), false); assert.equal(f.requests.length, 2); assert.equal(f.keys(), 2);
  assert.equal(await f.controller.confirmarResincronizacion(), true); assert.equal(f.controller.getSnapshot().conflicto, false);
});
test('409 posterior a incertidumbre no permite abandonar clave al resincronizar', async () => {
  const f = setup(); await f.ready; const first = f.controller.preguntar('primera', { tipo: 'INICIO' }); await flush(); f.requests[0].resolve(result); await first;
  const next = f.controller.preguntar('otra', { tipo: 'INICIO' }); await flush(); f.requests[1].reject(new f.ApiRequestError(503)); await next;
  const retry = f.controller.reintentar(); f.requests[2].reject(new f.ApiRequestError(409)); await retry;
  await f.controller.recuperarHistorial(); assert.equal(await f.controller.confirmarResincronizacion(), false);
  assert.equal(f.controller.getSnapshot().pendiente, true); assert.equal(f.keys(), 2);
});
test('lectura antigua de consumo no pisa una más reciente', async () => {
  const f = setup(), a = f.controller.actualizarConsumo(), b = f.controller.actualizarConsumo();
  f.consumption[1].resolve({ saldo: 5 }); await b; f.consumption[0].resolve({ saldo: 8 }); await a;
  assert.equal(f.controller.getSnapshot().consumo.saldo, 5);
});
test('reabre sesión con la misma clave y carga exacta después de incertidumbre', async () => {
  let saved = null;
  const shared = { leer: async () => saved, leerCheckpoint: async () => null, guardar: async value => { saved = value; }, resolver: async () => { saved = null; }, confirmar: async () => { saved = null; } };
  const f = setup(shared); await f.ready; const first = f.controller.preguntar('avance', { tipo: 'PROYECTO', id: 'p1' }); await flush();
  f.requests[0].reject(new f.ApiRequestError(503)); await first; const original = f.requests[0]; f.end();
  const next = setup(shared); await next.ready; assert.equal(next.controller.getSnapshot().pendiente, true);
  const retry = next.controller.reintentar(); assert.equal(next.requests[0].key, original.key); assert.equal(next.requests[0].body, original.body);
  next.requests[0].resolve(result); await retry; assert.equal(saved, null); assert.equal(next.keys(), 0);
});
test('error guardando intención impide enviar y crear más claves', async () => {
  const f = setup({ leer: async () => null, leerCheckpoint: async () => null, guardar: async () => { throw Error('storage'); }, resolver: async () => {}, confirmar: async () => {} });
  await f.ready; assert.equal(await f.controller.preguntar('avance', { tipo: 'INICIO' }), false);
  assert.equal(f.requests.length, 0); assert.equal(f.controller.getSnapshot().preparado, false);
  assert.equal(await f.controller.preguntar('otra', { tipo: 'INICIO' }), false); assert.equal(f.keys(), 1);
});
test('checkpoint solo expone historial reautorizado', async () => {
  const store = { leer: async () => null, leerCheckpoint: async () => ({ conversacionId: 'id-servidor', turno: 1 }), guardar: async () => {}, resolver: async () => {}, confirmar: async () => {} };
  const f = setup(store); await f.ready; assert.equal(f.controller.getSnapshot().mensajes[0].resultado.respuesta, '50 %');
  const g = setup(store, async () => { throw new Error('revocado'); }); await g.ready;
  assert.equal(g.controller.getSnapshot().mensajes.length, 0); assert.equal(g.controller.getSnapshot().preparado, false);
});
test('orientación sin conversación se conserva hasta confirmación explícita', async () => {
  let saved = null;
  const store = { leer: async () => saved, leerCheckpoint: async () => null, guardar: async v => { saved = v; }, resolver: async () => { saved = null; }, confirmar: async () => { throw Error('no aplica'); } };
  const f = setup(store); await f.ready; const p = f.controller.preguntar('orientación', { tipo: 'INICIO' }); await flush();
  f.requests[0].resolve({ ...result, conversacionId: null, turno: 0, consultaCobrada: false }); await p;
  assert.ok(saved); assert.equal(f.controller.getSnapshot().orientacionPendiente, true);
  assert.equal(await f.controller.reconocerOrientacion(), true); assert.equal(saved, null);
});
test('404 de historial permite limpiar solo referencia propia tras decisión explícita', async () => {
  let checkpoint = { conversacionId: 'id-servidor', turno: 1 }, clears = 0;
  const store = { leer: async () => null, leerCheckpoint: async () => checkpoint,
    limpiarCheckpointPropio: async () => { clears++; checkpoint = null; }, guardar: async () => {}, resolver: async () => {}, confirmar: async () => {} };
  let rejectHistory;
  const f = setup(store, () => new Promise((_, reject) => { rejectHistory = reject; }));
  await flush(); rejectHistory(new f.ApiRequestError(404)); await f.ready;
  assert.equal(clears, 0); assert.equal(f.controller.getSnapshot().limpieza, 'propio');
  assert.equal(await f.controller.limpiarReferencia(), true); assert.equal(clears, 1); assert.equal(f.controller.getSnapshot().preparado, true);
});
test('fallo posterior al borrado reconcilia con checkpoint e historial sin reenviar', async () => {
  let saved = null, cp = null;
  const store = { leer: async () => saved, leerCheckpoint: async () => cp, guardar: async value => { saved = value; },
    confirmar: async (_u, _k, id, turno) => { cp = { conversacionId: id, turno }; saved = null; throw Error('respuesta de borrado perdida'); }, resolver: async () => {} };
  const f = setup(store); await f.ready; const first = f.controller.preguntar('avance', { tipo: 'INICIO' }); await flush();
  f.requests[0].resolve(result); await first;
  assert.equal(f.requests.length, 1); assert.equal(f.controller.getSnapshot().pendiente, false);
  assert.equal(f.controller.getSnapshot().mensajes[0].resultado.respuesta, '50 %'); assert.match(f.controller.getSnapshot().aviso, /historial autorizado/);
});
test('si falla autorización tras borrado no reenvía ni expone historial', async () => {
  let saved = null, cp = null, calls = 0;
  const store = { leer: async () => saved, leerCheckpoint: async () => cp, guardar: async value => { saved = value; },
    confirmar: async (_u, _k, id, turno) => { cp = { conversacionId: id, turno }; saved = null; throw Error('ack perdido'); }, resolver: async () => {} };
  const f = setup(store, async () => { calls++; throw Error('no autorizado'); }); await f.ready;
  const first = f.controller.preguntar('avance', { tipo: 'INICIO' }); await flush(); f.requests[0].resolve(result); await first;
  await f.controller.reintentar(); assert.equal(f.requests.length, 1); assert.equal(calls, 1);
  assert.equal(f.controller.getSnapshot().preparado, false); assert.equal(f.controller.getSnapshot().mensajes.length, 0);
});
