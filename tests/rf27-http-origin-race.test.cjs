const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { loader, deferred } = require('./rf27-confirmation-fixture.cjs');
const tick = async () => { for (let i = 0; i < 20; i++) await Promise.resolve(); };
const response = (status = 200, value = { id: 'A', espacioId: 'E' }) => ({
  status, ok: status >= 200 && status < 300, headers: {}, text: async () => JSON.stringify(value),
});
async function setup({ frozenVersion = false } = {}) {
  const calls = [], timers = [], store = new Map();
  const loadRaw = loader({ 'expo-secure-store': {
    getItemAsync: async key => store.get(key) ?? null,
    setItemAsync: async (key, value) => { store.set(key, value); },
    deleteItemAsync: async key => { store.delete(key); },
  }, './config': { API_BASE_URL: 'https://synthetic.invalid/api/v1' } }, {
    Error,
    fetch: (url, options) => { const d = deferred(); calls.push({ url, options, ...d }); return d.promise; },
  });
  const load = file => loadRaw(path.normalize(file));
  const storage = load('src/api/tokenStorage.ts');
  const { SessionController } = load('src/auth/SessionController.ts');
  // Fijar SOLO el contador del doble aísla la evidencia de generation:
  // ni JWT, ni user, ni tokenVersion distinguen estos dos logins.
  const client = frozenVersion ? loader({ './config': { API_BASE_URL: 'https://synthetic.invalid/api/v1' },
    './tokenStorage': { getToken: storage.getToken, getTokenVersion: () => 7 } }, {
    Error,
    fetch: (url, options) => { const d = deferred(); calls.push({ url, options, ...d }); return d.promise; },
  })('src/api/client.ts') : load('src/api/client.ts');
  let user = 'u', jwt = 'synthetic', clears = 0, remoteLogout = 0, perfilHttp = false;
  const makeSession = () => new SessionController({
    ...storage, getTokenVersion: frozenVersion ? () => 7 : storage.getTokenVersion,
    perfil: () => perfilHttp ? client.request('/perfil') : Promise.resolve({ id: user }),
    logout: async () => { remoteLogout++; },
    login: async () => ({ usuario: { id: user }, accessToken: jwt }),
    registro: async () => { throw Error('Not used'); }, clearCache: () => { clears++; },
    status: e => e instanceof client.ApiRequestError ? e.statusCode : undefined,
    storageCritical: () => false,
  });
  let session = makeSession();
  const wire = () => client.setUnauthorizedHandler(session.unauthorized, session.capturarOrigenHttp);
  wire(); await session.bootstrap(); await session.iniciarSesion('', '');
  const { ChatHost } = load('src/lib/ChatHost.ts');
  const host = new ChatHost({ capturarSesion: session.capturarSesion,
    esSesionActual: session.esSesionActual, subscribeSesion: session.subscribe });
  const { ChatAccessConfirmation } = loader({ '../api/client': client }, {
    setTimeout: callback => { const t = { callback }; timers.push(t); return t; }, clearTimeout: () => {},
  })('src/lib/ChatAccessConfirmation.ts');
  const adapter = new ChatAccessConfirmation(host, session);
  const start = (using = adapter) => {
    const ticket = host.abrirChat('A'), seal = session.capturarSesion();
    return { ticket, seal, result: using.confirmar(ticket, seal) };
  };
  return { client, storage, calls, host, adapter, start, timers,
    get session() { return session; }, clears: () => clears, remoteLogout: () => remoteLogout,
    relogin: async (nextUser = user, nextJwt = jwt) => {
      await session.salirLocal(); user = nextUser; jwt = nextJwt; await session.iniciarSesion('', '');
    },
    replace: async () => { session = makeSession(); wire(); await session.bootstrap(); },
    perfilHttp: () => { perfilHttp = true; },
    newAdapter: () => new ChatAccessConfirmation(host, session),
    cleanup: () => { adapter.dispose(); host.dispose(); client.setUnauthorizedHandler(null); },
  };
}
async function confirm(f, op, index) {
  f.calls[index].resolve(response()); await tick();
  f.calls[index + 1].resolve(response(200, { id: 'E', asistenteActivo: true }));
  assert.equal(await op.result, true);
}

for (const [label, user, jwt, frozenVersion] of [
  ['otra cuenta', 'v', 'new', false], ['misma cuenta JWT nuevo', 'u', 'new', false],
  ['misma cuenta mismo JWT', 'u', 'synthetic', false],
  ['SOLO generation distingue mismo user/JWT/version', 'u', 'synthetic', true],
]) {
  test(`401 antiguo no cierra nuevo login: ${label}`, async () => {
    const f = await setup({ frozenVersion }); const old = f.start(); const seal = old.seal;
    await f.relogin(user, jwt); assert.notEqual(f.session.capturarSesion().generation, seal.generation);
    const next = f.start(); await confirm(f, next, 1); const clears = f.clears();
    f.calls[0].resolve(response(401)); assert.equal(await old.result, false); await tick();
    assert.equal(f.session.getSnapshot().estado, 'autenticado');
    assert.equal(f.host.getSnapshot().context.proyectoId, 'A'); assert.equal(f.clears(), clears);
    f.cleanup();
  });
}
test('401 vigente: cierre global real síncrono, purga del Host y limpieza de credencial', async () => {
  const f = await setup(); const op = f.start(); f.calls[0].resolve(response(401));
  assert.equal(await op.result, false); await tick();
  assert.equal(f.session.getSnapshot().estado, 'no-autenticado'); assert.equal(f.storage.getToken(), null);
  assert.equal(f.host.getSnapshot().context, null); assert.equal(f.remoteLogout(), 0);
  assert.match(f.session.getSnapshot().aviso, /ya no es válida/); f.cleanup();
});
test('401 concurrentes del mismo origen realizan una sola limpieza global', async () => {
  const f = await setup(); const a = f.client.request('/proyectos/A'), b = f.client.request('/espacios/E');
  const done = Promise.allSettled([a, b]); const version = f.storage.getTokenVersion(), clears = f.clears();
  f.calls[0].resolve(response(401)); f.calls[1].resolve(response(401));
  const results = await done; await tick(); assert.ok(results.every(r => r.status === 'rejected'));
  assert.equal(f.storage.getTokenVersion(), version + 1); assert.equal(f.clears(), clears + 1);
  assert.equal(f.session.getSnapshot().estado, 'no-autenticado'); f.cleanup();
});
test('logout manual y 401 tardío no repiten limpieza ni aviso de sesión inválida', async () => {
  const f = await setup(); const op = f.start(); await f.session.cerrarSesion();
  const version = f.storage.getTokenVersion(), clears = f.clears();
  f.calls[0].resolve(response(401)); assert.equal(await op.result, false); await tick();
  assert.equal(f.storage.getTokenVersion(), version); assert.equal(f.clears(), clears);
  assert.equal(f.session.getSnapshot().aviso, null); assert.equal(f.remoteLogout(), 1); f.cleanup();
});
for (const stage of ['cabeceras', 'cuerpo', '204']) {
  test(`éxito antiguo no entrega datos/callback de cabeceras tras invalidación: ${stage}`, async () => {
    const f = await setup({ frozenVersion: true }); let headers = 0;
    const p = f.client.request('/proyectos/A', { onResponseHeaders: () => { headers++; } });
    const result = Promise.allSettled([p]); const body = deferred();
    if (stage === 'cuerpo') { f.calls[0].resolve({ ...response(), text: () => body.promise }); await tick(); }
    await f.relogin();
    if (stage === 'cuerpo') body.resolve('{"dato":"old"}');
    else f.calls[0].resolve(response(stage === '204' ? 204 : 200));
    const [r] = await result; assert.equal(r.status, 'rejected'); assert.equal(r.reason.error, 'SessionChanged');
    assert.equal(headers, stage === 'cuerpo' ? 1 : 0); assert.equal(f.session.getSnapshot().estado, 'autenticado'); f.cleanup();
  });
}
test('reemplazar wiring/contexto descarta old401 aun con igual sello numérico y token', async () => {
  const f = await setup(); const p = f.client.request('/proyectos/A'); const result = Promise.allSettled([p]);
  const version = f.storage.getTokenVersion(); await f.replace(); const seal = f.session.capturarSesion();
  f.calls[0].resolve(response(401)); await result; await tick();
  assert.equal(f.storage.getTokenVersion(), version); assert.equal(f.session.esSesionActual(seal), true); f.cleanup();
});
test('un adaptador nuevo conserva T2 frente a 401 de otra generación Auth', async () => {
  const f = await setup(); const old = f.start(); f.adapter.dispose(); await f.relogin();
  const nextAdapter = f.newAdapter(); const next = f.start(nextAdapter); await confirm(f, next, 1);
  f.calls[0].resolve(response(401)); assert.equal(await old.result, false); await tick();
  assert.equal(f.session.getSnapshot().estado, 'autenticado'); assert.ok(f.host.getSnapshot().context);
  nextAdapter.dispose(); f.cleanup();
});
test('close/reopen bajo MISMA Auth: 401 T1 mantiene invalidación global legítima de T2', async () => {
  const f = await setup(); const old = f.start(); f.host.cerrarChat();
  const next = f.start(); await confirm(f, next, 1);
  f.calls[0].resolve(response(401)); assert.equal(await old.result, false); await tick();
  assert.equal(f.session.getSnapshot().estado, 'no-autenticado'); assert.equal(f.host.getSnapshot().context, null); f.cleanup();
});
test('éxito de confirmación anterior tras logout y nuevo login no autoriza ni dispara segundo GET', async () => {
  const f = await setup(); const old = f.start(); await f.relogin();
  f.calls[0].resolve(response()); assert.equal(await old.result, false);
  assert.equal(f.calls.length, 1); assert.equal(f.host.getSnapshot().context, null); f.cleanup();
});
test('GET /perfil durante revalidación conserva política401 aunque capturarSesion sea null', async () => {
  const f = await setup(); f.perfilHttp(); const p = f.session.revalidar();
  assert.equal(f.session.capturarSesion(), null); f.calls[0].resolve(response(401)); await p; await tick();
  assert.equal(f.session.getSnapshot().estado, 'no-autenticado'); assert.equal(f.storage.getToken(), null); f.cleanup();
});
test('guardar credencial nunca reinicia tokenVersion y mismo JWT incrementa versión', async () => {
  const f = await setup(); const a = f.storage.getTokenVersion();
  await f.storage.saveToken('synthetic'); const b = f.storage.getTokenVersion();
  await f.relogin(); assert.ok(b > a); assert.ok(f.storage.getTokenVersion() > b); f.cleanup();
});
for (const status of [403, 404, 408, 429, 500]) {
  test(`error ${status} conserva normalización y no cierra Auth`, async () => {
    const f = await setup(); const p = f.client.request('/proyectos/A'); const result = Promise.allSettled([p]);
    f.calls[0].resolve(response(status, { error: 'Existing', message: ['igual'] }));
    const [r] = await result; assert.equal(r.reason.statusCode, status); assert.equal(r.reason.message, 'igual');
    assert.equal(f.session.getSnapshot().estado, 'autenticado'); f.cleanup();
  });
}
test('401 público no cierra sesión y bearer explícito conserva política aislada', async () => {
  const f = await setup(); const a = f.client.request('/auth/login', { auth: false });
  const b = f.client.request('/auth/logout', { bearer: 'synthetic' }); const results = Promise.allSettled([a, b]);
  f.calls[0].resolve(response(401)); f.calls[1].resolve(response(401)); await results;
  assert.equal(f.session.getSnapshot().estado, 'autenticado'); f.cleanup();
});
test('AuthContext cablea el origen opaco del controller real sin capturar JWT adicional', () => {
  const source = fs.readFileSync('src/auth/AuthContext.tsx', 'utf8');
  assert.match(source, /setUnauthorizedHandler\(controller\.unauthorized, controller\.capturarOrigenHttp\)/);
  assert.match(source, /setUnauthorizedHandler\(null\)/);
});
test('401 vigente invalida al recibir cabeceras sin consumir cuerpo potencialmente colgado', async () => {
  const f = await setup(); const op = f.start(); let reads = 0;
  f.calls[0].resolve({ ...response(401), text: () => { reads++; return deferred().promise; } });
  assert.equal(await op.result, false); assert.equal(reads, 0); await tick();
  assert.equal(f.session.getSnapshot().estado, 'no-autenticado'); f.cleanup();
});
for (const status of [200, 401]) {
  test(`segundo GET antiguo ${status} no confirma/invalida T2 con nueva Auth`, async () => {
    const f = await setup(); const old = f.start(); f.calls[0].resolve(response()); await tick();
    await f.relogin(); const next = f.start(); await confirm(f, next, 2);
    f.calls[1].resolve(response(status, { id: 'E', asistenteActivo: true }));
    assert.equal(await old.result, false); assert.equal(f.session.getSnapshot().estado, 'autenticado');
    assert.ok(f.host.getSnapshot().context); f.cleanup();
  });
}
test('nuevo wiring rechaza también late success y no entrega headers al contexto nuevo', async () => {
  const f = await setup(); let headers = 0;
  const p = f.client.request('/proyectos/A', { onResponseHeaders: () => { headers++; } });
  const result = Promise.allSettled([p]); await f.replace(); f.calls[0].resolve(response());
  const [r] = await result; assert.equal(r.reason.error, 'SessionChanged'); assert.equal(headers, 0); f.cleanup();
});
test('red mantiene error0 y sesión; AbortError no se normaliza ni cierra Auth', async () => {
  const f = await setup(); const a = f.client.request('/proyectos/A'), b = f.client.request('/espacios/E');
  const done = Promise.allSettled([a, b]); const abort = new Error('cancel'); abort.name = 'AbortError';
  f.calls[0].reject(new Error('offline')); f.calls[1].reject(abort);
  const [ra, rb] = await done; assert.equal(ra.reason.statusCode, 0); assert.equal(rb.reason, abort);
  assert.equal(f.session.getSnapshot().estado, 'autenticado'); f.cleanup();
});
test('revalidación temporal503 conserva credencial y estado error-validacion preexistentes', async () => {
  const f = await setup(); f.perfilHttp(); const token = f.storage.getToken(), version = f.storage.getTokenVersion();
  const p = f.session.revalidar(); f.calls[0].resolve(response(503)); await p;
  assert.equal(f.session.getSnapshot().estado, 'error-validacion');
  assert.equal(f.storage.getToken(), token); assert.equal(f.storage.getTokenVersion(), version); f.cleanup();
});
test('cambio de tokenVersion sin nueva generation basta para descartar401 anterior', async () => {
  const f = await setup(); const op = f.start(); const old = f.session.capturarSesion();
  await f.storage.saveToken('replacement');
  assert.equal(f.session.capturarSesion().generation, old.generation);
  f.calls[0].resolve(response(401)); assert.equal(await op.result, false); await tick();
  assert.equal(f.session.getSnapshot().estado, 'autenticado'); assert.equal(f.storage.getToken(), 'replacement'); f.cleanup();
});
