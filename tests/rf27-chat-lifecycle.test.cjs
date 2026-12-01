const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const ts = require('typescript');
const cache = new Map();
function load(file) {
  if (cache.has(file)) return cache.get(file);
  const exports = {};
  vm.runInNewContext(ts.transpileModule(fs.readFileSync(file, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText, { exports, require: name => {
    assert.equal(name, './ChatSessionReducer');
    return load('src/lib/ChatSessionReducer.ts');
  } });
  cache.set(file, exports);
  return exports;
}
const { ChatLifecycleAdapter } = load('src/lib/ChatLifecycleAdapter.ts');
const { SessionController } = load('src/auth/SessionController.ts');
async function fixture() {
  let token = null, version = 0, user = 'u';
  const usuario = () => ({ id: user, nombre: 'Sintético' });
  const session = new SessionController({
    loadToken: async () => null, getToken: () => token, getTokenVersion: () => version,
    clearToken: async () => { token = null; version++; },
    saveToken: async value => { token = value; version++; },
    perfil: async () => usuario(), logout: async () => {},
    login: async () => ({ usuario: usuario(), accessToken: 'synthetic' }),
    registro: async () => { throw Error('No usado'); },
    clearCache: () => {}, status: () => 0, storageCritical: () => false,
  });
  await session.bootstrap(); await session.iniciarSesion('', '');
  const a = new ChatLifecycleAdapter(session);
  const authorize = (p = 'A') => {
    const ticket = a.seleccionarProyecto(p);
    assert.ok(ticket); assert.equal(a.autorizar(ticket, session.capturarSesion()), true);
    assert.equal(a.abrir(), true);
  };
  authorize();
  return { a, session, authorize, tokenChange: () => { version++; }, userChange: id => { user = id; } };
}
test('A-B-A rápido invalida pending y autorizaciones fuera de orden', async () => {
  const { a, session } = await fixture();
  const old = a.preguntar('uno');
  const b = a.seleccionarProyecto('B'), next = a.seleccionarProyecto('A');
  assert.equal(a.autorizar(b, session.capturarSesion()), false);
  assert.equal(a.autorizar(next, session.capturarSesion()), true); a.abrir();
  const fresh = a.preguntar('dos');
  assert.equal(a.respuesta(old, 'tarde'), false);
  assert.notEqual(old.token.session, fresh.token.session);
  assert.equal(a.respuesta(fresh, 'actual'), true);
});
test('logout real durante pending se observa antes de callback, sin suscripción', async () => {
  const { a, session } = await fixture(); const old = a.preguntar('uno');
  await session.cerrarSesion();
  assert.equal(a.respuesta(old, 'tarde'), false);
  assert.equal(a.getSnapshot().messages.length, 0); assert.equal(a.abrir(), false);
});
test('logout explícito purga y exige autorización nueva incluso con Auth aún vigente', async () => {
  const { a, authorize } = await fixture(); const old = a.preguntar('uno');
  a.logout(); assert.equal(a.abrir(), false); authorize();
  assert.equal(a.error(old, 'conexion'), false);
});
test('cerrar-reabrir mismo contexto conserva seriales y rechaza late callback', async () => {
  const { a } = await fixture(); const old = a.preguntar('uno');
  a.cerrar(); assert.equal(a.getSnapshot().messages.length, 0); a.abrir();
  const next = a.preguntar('dos');
  assert.ok(next.token.operation > old.token.operation);
  assert.equal(a.respuesta(old, 'tarde'), false); assert.equal(a.respuesta(next, 'ok'), true);
});
test('cambio de usuario real exige contexto autorizado nuevo', async () => {
  const { a, session, userChange, authorize } = await fixture(); const old = a.preguntar('uno');
  await session.cerrarSesion(); userChange('v'); await session.iniciarSesion('', '');
  assert.equal(a.respuesta(old, 'privado'), false); assert.equal(a.abrir(), false);
  authorize(); assert.equal(a.getSnapshot().context.usuarioId, 'v');
});
test('cambio de proyecto limpia antes de aceptar callback', async () => {
  const { a } = await fixture(); const old = a.preguntar('uno'); a.seleccionarProyecto('B');
  assert.equal(a.respuesta(old, 'privado'), false); assert.equal(a.abrir(), false);
  assert.equal(a.getSnapshot().pending, null);
});
for (const change of ['generation', 'tokenVersion']) test(`sello real ${change} invalida antes de callback`, async () => {
  const { a, session, tokenChange } = await fixture(); const old = a.preguntar('uno');
  if (change === 'generation') await session.revalidar(); else tokenChange();
  assert.equal(a.respuesta(old, 'privado'), false); assert.equal(a.abrir(), false);
  assert.equal(a.getSnapshot().messages.length, 0);
});
test('revocación invalida ticket y no permite reabrir sin autorización explícita nueva', async () => {
  const { a, session, authorize } = await fixture(); const old = a.preguntar('uno');
  const ticket = a.seleccionarProyecto('A'); a.accesoInvalidado();
  assert.equal(a.autorizar(ticket, session.capturarSesion()), false);
  assert.equal(a.abrir(), false); assert.equal(a.respuesta(old, 'tarde'), false);
  authorize(); assert.equal(a.getSnapshot().messages.length, 0);
});
test('mismatch de sello no autoriza; ticket válido aún puede completarse', async () => {
  const { a, session } = await fixture(); const ticket = a.seleccionarProyecto('A');
  const stamp = session.capturarSesion();
  assert.equal(a.autorizar(ticket, { ...stamp, usuarioId: 'otro' }), false);
  assert.equal(a.abrir(), false); assert.equal(a.autorizar(ticket, stamp), true);
});
test('out-of-order y mismatch no consumen operación válida; solo un pending del núcleo', async () => {
  const { a } = await fixture(); const one = a.preguntar('uno');
  assert.equal(a.preguntar('ocupado'), null);
  assert.equal(a.respuesta({ ...one, context: { ...one.context, proyectoId: 'B' } }, 'no'), false);
  assert.equal(a.error(one, 'conexion'), true); const two = a.preguntar('dos');
  assert.equal(a.respuesta(one, 'tarde'), false);
  assert.equal(a.respuesta(two, 'actual'), true);
  assert.deepEqual(Object.keys(two.payload), ['pregunta']);
});
test('dispose permanente rechaza apertura, autorización, respuestas y errores tardíos', async () => {
  const { a, session } = await fixture(); const old = a.preguntar('uno');
  const ticket = a.seleccionarProyecto('B'); a.dispose(); a.dispose();
  assert.equal(a.respuesta(old, 'tarde'), false); assert.equal(a.error(old, 'conexion'), false);
  assert.equal(a.autorizar(ticket, session.capturarSesion()), false);
  assert.equal(a.seleccionarProyecto('A'), null); assert.equal(a.abrir(), false);
  assert.equal(a.preguntar('no'), null); assert.equal(a.getSnapshot().messages.length, 0);
});
test('construcción y operaciones no añaden listeners ni invocan métodos mutadores Auth', () => {
  let reads = 0;
  const session = { capturarSesion: () => { reads++; return null; }, esSesionActual: () => false };
  const a = new ChatLifecycleAdapter(session);
  assert.equal(reads, 0); assert.equal(a.seleccionarProyecto('A'), null); a.dispose();
  assert.equal(reads, 1);
});
