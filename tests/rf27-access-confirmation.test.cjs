const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { fixture, loader, deferred } = require('./rf27-confirmation-fixture.cjs');
async function setup({ realClient = false } = {}) {
  const f = await fixture(), calls = [], timers = [];
  let global401 = 0;
  const get = path => { const d = deferred(); calls.push({ path, ...d }); return d.promise; };
  const globals = {};
  const overrides = { '../api/client': { request: () => { throw Error('Inject fake HTTP'); } } };
  let client;
  if (realClient) {
    globals.fetch = (url, options) => { const d = deferred(); calls.push({ path: url, options, ...d }); return d.promise; };
    client = loader({ './config': { API_BASE_URL: 'https://synthetic.invalid/api/v1' },
      './tokenStorage': { getToken: () => 'synthetic', getTokenVersion: () => f.session.capturarSesion()?.tokenVersion } }, globals)('src/api/client.ts');
    client.setUnauthorizedHandler(() => { global401++; });
    overrides['../api/client'] = client;
  }
  globals.setTimeout = callback => { const timer = { callback, cleared: false }; timers.push(timer); return timer; };
  globals.clearTimeout = timer => { timer.cleared = true; };
  const { ChatAccessConfirmation } = loader(overrides, globals)('src/lib/ChatAccessConfirmation.ts');
  const d = { get: realClient ? path => client.request(path, { method: 'GET' }) : get,
    schedule: callback => { const timer = { callback, cleared: false }; timers.push(timer); return () => { timer.cleared = true; }; } };
  const adapter = realClient ? new ChatAccessConfirmation(f.host, f.session)
    : new ChatAccessConfirmation(f.host, f.session, d);
  const start = (project = 'A') => {
    const ticket = f.host.abrirChat(project), seal = f.session.capturarSesion();
    const result = adapter.confirmar(ticket, seal);
    return { ticket, seal, result };
  };
  const cleanup = () => { adapter.dispose(); f.host.dispose(); };
  return { ...f, adapter, calls, timers, start, cleanup, global401: () => global401 };
}
const tick = async () => { for (let i = 0; i < 12; i++) await Promise.resolve(); };
const project = (id = 'A') => ({ id, espacioId: 'E' });
const space = { id: 'E', asistenteActivo: true };
const response = (value, status = 200) => ({ status, ok: status === 200, headers: {}, text: async () => JSON.stringify(value) });
async function success(f, operation, base = 0) {
  f.calls[base].resolve(project(operation.ticket.context.proyectoId)); await tick();
  f.calls[base + 1].resolve(space); assert.equal(await operation.result, true);
}

test('solo confirmación explícita; oculto hasta ambos GET; éxito sin payloads en historial', async () => {
  const f = await setup(); assert.equal(f.calls.length, 0);
  const op = f.start(); assert.equal(f.host.getSnapshot().context, null);
  assert.equal(f.host.preguntar('no'), null); assert.equal(f.calls[0].path, '/proyectos/A');
  f.calls[0].resolve({ ...project(), nombre: 'not-retained', progreso: 73 }); await tick();
  assert.equal(f.calls[1].path, '/espacios/E'); assert.equal(f.host.getSnapshot().context, null);
  f.calls[1].resolve(space); assert.equal(await op.result, true);
  assert.equal(f.host.getSnapshot().context.proyectoId, 'A');
  assert.equal(f.host.getSnapshot().messages.length, 0); assert.equal(f.timers[0].cleared, true);
  assert.equal(await f.adapter.confirmar(op.ticket, op.seal), false);
  assert.equal(f.calls.length, 2); f.cleanup();
});
for (const status of [401, 403, 404, 0]) {
  for (const stage of ['proyecto', 'espacio']) {
    test(`${stage}: ${status === 404 ? '404 eliminado/ajeno' : status} invalida ticket actual sin historial de error`, async () => {
      const f = await setup(); const op = f.start(); let index = 0;
      if (stage === 'espacio') { f.calls[0].resolve(project()); await tick(); index = 1; }
      f.calls[index].reject({ statusCode: status, body: 'SENSITIVE', headers: { Authorization: 'SECRET' } });
      assert.equal(await op.result, false); assert.equal(f.host.getSnapshot().context, null);
      assert.equal(f.host.getSnapshot().messages.length, 0);
      assert.equal(f.host.confirmarAcceso(op.ticket, op.seal), false);
      assert.ok(f.session.capturarSesion()); f.cleanup();
    });
  }
}
for (const [label, value] of [
  ['null', null], ['array', []], ['id ajeno', project('B')], ['id numérico', { id: 1, espacioId: 'E' }],
  ['sin espacio', { id: 'A' }], ['espacio vacío', { id: 'A', espacioId: ' ' }],
  ['espacio numérico', { id: 'A', espacioId: 1 }], ['envelope', { datos: project() }],
]) {
  test(`shape proyecto ${label} falla cerrado sin segundo GET`, async () => {
    const f = await setup(); const op = f.start(); f.calls[0].resolve(value);
    assert.equal(await op.result, false); assert.equal(f.calls.length, 1);
    assert.equal(f.host.confirmarAcceso(op.ticket, op.seal), false); f.cleanup();
  });
}
for (const [label, value] of [
  ['null', null], ['array', []], ['id ajeno', { ...space, id: 'F' }],
  ['false', { id: 'E', asistenteActivo: false }], ['ausente', { id: 'E' }],
  ['string', { id: 'E', asistenteActivo: 'true' }], ['uno', { id: 'E', asistenteActivo: 1 }],
]) {
  test(`shape/flag espacio ${label}: nunca fabricar true`, async () => {
    const f = await setup(); const op = f.start(); f.calls[0].resolve(project()); await tick();
    f.calls[1].resolve(value); assert.equal(await op.result, false);
    assert.equal(f.host.confirmarAcceso(op.ticket, op.seal), false); f.cleanup();
  });
}
for (const late of ['success', 'error', 'timeout', 'revocación']) {
  test(`T1 esperando espacio; close/reopen T2 mismo sello; ${late} T1 no borra T2`, async () => {
    const f = await setup(); const one = f.start();
    f.calls[0].resolve(project()); await tick();
    f.host.cerrarChat(); const two = f.start(); await success(f, two, 2);
    assert.deepEqual(one.ticket.context, two.ticket.context);
    const cmd = f.host.preguntar('T2'), before = f.host.getSnapshot();
    if (late === 'timeout') f.timers[0].callback();
    else if (late === 'revocación') assert.equal(f.adapter.revocar(one.ticket, one.seal), false);
    else if (late === 'success') f.calls[1].resolve(space);
    else f.calls[1].reject({ statusCode: 403 });
    assert.equal(await one.result, false); assert.equal(f.host.getSnapshot(), before);
    // Una respuesta posterior a timeout/revocación tampoco reabre ni invalida.
    f.calls[1].resolve(space); await tick(); assert.equal(f.host.getSnapshot(), before);
    assert.equal(f.host.respuesta(cmd, 'T2 vigente'), true); f.cleanup();
  });
}
for (const stage of [0, 1]) {
  for (const event of ['logout', 'usuario', 'proyecto', 'unmount', 'host-unmount']) {
    test(`${event} durante GET${stage + 1}: éxito tardío invisible`, async () => {
      const f = await setup(); const op = f.start();
      if (stage === 1) { f.calls[0].resolve(project()); await tick(); }
      if (event === 'logout' || event === 'usuario') {
        await f.session.cerrarSesion();
        if (event === 'usuario') { f.user('v'); await f.session.iniciarSesion('', ''); }
      } else if (event === 'proyecto') f.host.abrirChat('B');
      else if (event === 'unmount') { f.adapter.dispose(); f.adapter.dispose(); }
      else f.host.dispose();
      f.calls[stage].resolve(stage ? space : project()); await tick();
      // Un cambio de proyecto directo no es observable por el adaptador; el Host
      // rechaza por identidad al finalizar los GET, sin tocar la nueva selección.
      if (f.calls.length > stage + 1) f.calls[stage + 1].resolve(space);
      assert.equal(await op.result, false); assert.equal(f.host.getSnapshot().context, null);
      assert.equal(f.host.getSnapshot().messages.length, 0); f.cleanup();
    });
  }
}
test('timeout actual seguido de success/error tardíos no revive el ticket', async () => {
  const f = await setup(); const op = f.start(); f.timers[0].callback();
  assert.equal(await op.result, false); f.calls[0].resolve(project()); await tick();
  assert.equal(f.calls.length, 1); assert.equal(f.host.confirmarAcceso(op.ticket, op.seal), false);
  const next = f.start(); f.timers[1].callback(); assert.equal(await next.result, false);
  f.calls[1].reject(Error('late network')); await tick(); assert.equal(f.host.getSnapshot().context, null); f.cleanup();
});
test('revocación actual tras éxito y dispose purgan solo su ticket, no otro consumidor', async () => {
  const f = await setup(); const one = f.start(); await success(f, one);
  const cmd = f.host.preguntar('privado'); assert.equal(f.adapter.revocar(one.ticket, one.seal), true);
  assert.equal(f.host.respuesta(cmd, 'late'), false); assert.equal(f.host.getSnapshot().messages.length, 0);
  const two = f.start(); await success(f, two, 2); f.adapter.dispose();
  assert.equal(f.host.getSnapshot().context, null);
  assert.equal(await f.adapter.confirmar(two.ticket, two.seal), false); f.cleanup();
});
test('dispose antiguo no invalida apertura externa T2 confirmada', async () => {
  const f = await setup(); const op = f.start(); await success(f, op);
  f.host.cerrarChat(); const ticket = f.host.abrirChat('A');
  assert.equal(f.host.confirmarAcceso(ticket, f.session.capturarSesion()), true);
  f.host.preguntar('nuevo'); const before = f.host.getSnapshot(); f.adapter.dispose();
  assert.equal(f.host.getSnapshot(), before); f.cleanup();
});
test('sello original copiado; contexto ajeno/obsoleto no inicia HTTP', async () => {
  const f = await setup(); const ticket = f.host.abrirChat('A');
  const wrong = { ...f.session.capturarSesion(), usuarioId: 'v' };
  assert.equal(await f.adapter.confirmar(ticket, wrong), false); assert.equal(f.calls.length, 0);
  const op = f.start(); op.seal.usuarioId = 'mutated'; await success(f, op); f.cleanup();
});
test('cliente HTTP real con fetch fake: 401 actual y tardío mantienen handler global, sin abort/bearer especial', async () => {
  const f = await setup({ realClient: true }); const old = f.start(); f.timers[0].callback();
  assert.equal(await old.result, false);
  const fresh = f.start(); f.calls[1].resolve(response(project())); await tick();
  f.calls[2].resolve(response(space)); assert.equal(await fresh.result, true);
  const before = f.host.getSnapshot(); f.calls[0].resolve(response({}, 401)); await tick();
  assert.equal(f.global401(), 1); assert.equal(f.host.getSnapshot(), before);
  // Handler de prueba espía; en producción su efecto Auth global preexistente no
  // queda desactivado por la cancelación lógica del adaptador.
  const current = f.start(); f.calls[3].resolve(response({}, 401));
  assert.equal(await current.result, false); assert.equal(f.global401(), 2);
  assert.equal(f.calls[0].options.signal, undefined);
  assert.equal(f.calls[0].options.headers.Authorization, 'Bearer synthetic'); f.cleanup();
});
test('cliente HTTP real/fetch fake: JSON malformado falla cerrado', async () => {
  const f = await setup({ realClient: true }); const op = f.start();
  f.calls[0].resolve({ ...response({}), text: async () => '{' });
  assert.equal(await op.result, false); assert.equal(f.host.confirmarAcceso(op.ticket, op.seal), false); f.cleanup();
});
test('cliente HTTP real/fetch fake: red caída y flag false, sin caché positiva previa', async () => {
  const f = await setup({ realClient: true }); const first = f.start();
  f.calls[0].resolve(response(project())); await tick(); f.calls[1].resolve(response(space));
  assert.equal(await first.result, true);
  const second = f.start(); assert.equal(f.host.getSnapshot().context, null);
  f.calls[2].resolve(response(project())); await tick();
  f.calls[3].resolve(response({ id: 'E', asistenteActivo: false }));
  assert.equal(await second.result, false);
  const third = f.start(); f.calls[4].reject(Error('offline'));
  assert.equal(await third.result, false); assert.equal(f.calls.length, 5);
  assert.equal(f.calls[4].options.method, 'GET');
  assert.equal(f.calls[4].path, 'https://synthetic.invalid/api/v1/proyectos/A');
  assert.equal(f.host.getSnapshot().messages.length, 0); f.cleanup();
});
test('sin automontaje, persistencia, logs, cuota o transporte de preguntas', () => {
  const source = fs.readFileSync('src/lib/ChatAccessConfirmation.ts', 'utf8');
  assert.doesNotMatch(source, /console\.|AsyncStorage|SecureStore|setItem|localStorage|asistente\/consultas|useQuery/);
  for (const file of ['App.tsx', 'src/lib/ChatHostContext.tsx', 'src/auth/AuthContext.tsx']) {
    assert.doesNotMatch(fs.readFileSync(file, 'utf8'), /ChatAccessConfirmation/);
  }
});
