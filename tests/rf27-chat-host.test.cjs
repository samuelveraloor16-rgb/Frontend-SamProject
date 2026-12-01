const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');
const cache = new Map();
function load(file) {
  if (cache.has(file)) return cache.get(file);
  const exports = {};
  vm.runInNewContext(ts.transpileModule(fs.readFileSync(file, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText, { exports, require: name => {
    assert.ok(name.startsWith('.'), `Sin I/O ni dependencias externas: ${name}`);
    return load(path.join(path.dirname(file), name + '.ts'));
  } });
  cache.set(file, exports); return exports;
}
const { ChatHost } = load('src/lib/ChatHost.ts');
const { SessionController } = load('src/auth/SessionController.ts');
async function fixture() {
  let token = null, version = 0, user = 'u', listeners = 0, notifications = 0;
  const usuario = () => ({ id: user, nombre: 'Sintético' });
  const session = new SessionController({
    loadToken: async () => null, getToken: () => token, getTokenVersion: () => version,
    clearToken: async () => { token = null; version++; },
    saveToken: async value => { token = value; version++; },
    perfil: async () => usuario(), logout: async () => {},
    login: async () => ({ usuario: usuario(), accessToken: 'synthetic' }),
    registro: async () => { throw Error('No usado'); }, clearCache: () => {},
    status: () => 0, storageCritical: () => false,
  });
  await session.bootstrap(); await session.iniciarSesion('', '');
  const auth = { capturarSesion: session.capturarSesion, esSesionActual: session.esSesionActual,
    subscribeSesion: listener => {
      listeners++;
      const off = session.subscribe(() => { notifications++; listener(); });
      return () => { listeners--; off(); };
    } };
  const host = new ChatHost(auth);
  const open = (p = 'A', h = host) => {
    const ticket = h.abrirChat(p);
    assert.ok(ticket);
    // Simula exclusivamente una confirmación futura explícita, NO un permiso
    // backend real ni un comportamiento automático del host productivo.
    assert.equal(h.confirmarAcceso(ticket, session.capturarSesion()), true);
  };
  return { host, auth, session, open, user: id => { user = id; },
    listeners: () => listeners, notifications: () => notifications };
}
test('inactivo al montar; apertura voluntaria autenticada no fabrica autorización', async () => {
  const { host } = await fixture();
  assert.equal(host.getSnapshot().context, null);
  assert.equal(host.preguntar('no'), null);
  assert.ok(host.abrirChat('A'));
  assert.equal(host.getSnapshot().context, null);
  assert.equal(host.preguntar('no'), null);
  host.dispose();
});
test('cerrar invalida autorización pendiente y callback; reapertura exige ticket nuevo', async () => {
  const { host, session, open } = await fixture(); open();
  const command = host.preguntar('uno'); host.cerrarChat();
  assert.equal(host.respuesta(command, 'tarde'), false);
  const ticket = host.abrirChat('A'); host.cerrarChat();
  assert.equal(host.confirmarAcceso(ticket, session.capturarSesion()), false);
  assert.equal(host.preguntar('no'), null); open();
  const next = host.preguntar('dos');
  assert.ok(next.token.operation > command.token.operation);
  assert.equal(host.respuesta(command, 'tarde'), false); host.dispose();
});
test('logout real purga síncronamente SIN render ni lectura getSnapshot', async () => {
  const { host, session, open } = await fixture(); open(); host.preguntar('privado');
  const logout = session.cerrarSesion();
  // Observación white-box intencional: getSnapshot sincroniza y ocultaría un fallo.
  assert.equal(host.adapter.state.messages.length, 0);
  assert.equal(host.adapter.state.pending, null);
  assert.equal(host.adapter.state.context, null);
  await logout; host.dispose();
});
test('identidad u-v-u real no recupera mensajes ni callbacks', async () => {
  const f = await fixture(); f.open(); const old = f.host.preguntar('uno');
  for (const user of ['v', 'u']) {
    await f.session.cerrarSesion(); f.user(user); await f.session.iniciarSesion('', '');
    f.open(); assert.equal(f.host.getSnapshot().context.usuarioId, user);
    assert.equal(f.host.respuesta(old, 'privado'), false);
  }
  f.host.dispose();
});
test('proyecto A-B-A rechaza tickets/operaciones originales', async () => {
  const { host, session, open } = await fixture(); open(); const old = host.preguntar('uno');
  const b = host.abrirChat('B'), a = host.abrirChat('A');
  assert.equal(host.confirmarAcceso(b, session.capturarSesion()), false);
  assert.equal(host.confirmarAcceso(a, session.capturarSesion()), true);
  assert.equal(host.respuesta(old, 'tarde'), false);
  assert.equal(host.getSnapshot().messages.length, 0); host.dispose();
});
test('revocación notificada elimina memoria y confirmación pendiente', async () => {
  const { host, session, open } = await fixture(); open(); const old = host.preguntar('uno');
  host.notificarRevocacion(); assert.equal(host.adapter.state.messages.length, 0);
  assert.equal(host.error(old, 'conexion'), false);
  const ticket = host.abrirChat('A'); host.notificarRevocacion();
  assert.equal(host.confirmarAcceso(ticket, session.capturarSesion()), false); host.dispose();
});
test('unmount/remount tipo StrictMode: un listener, dispose idempotente y late aislado', async () => {
  const f = await fixture(); f.open(); const old = f.host.preguntar('uno');
  assert.equal(f.listeners(), 1); f.host.dispose(); f.host.dispose(); assert.equal(f.listeners(), 0);
  const mounted = new ChatHost(f.auth); assert.equal(f.listeners(), 1); f.open('A', mounted);
  const fresh = mounted.preguntar('dos');
  assert.equal(f.host.respuesta(old, 'tarde'), false);
  // Incluso con contadores iguales en instancias distintas, no acepta comandos ajenos.
  assert.equal(mounted.respuesta(old, 'tarde'), false);
  assert.equal(mounted.respuesta(fresh, 'actual'), true);
  mounted.dispose(); const n = f.notifications(); await f.session.cerrarSesion();
  assert.equal(f.notifications(), n); assert.equal(f.listeners(), 0);
});
test('revalidación real purga por notificación, no solo por lectura', async () => {
  const { host, session, open } = await fixture(); open(); host.preguntar('uno');
  const validation = session.revalidar(); assert.equal(host.adapter.state.messages.length, 0);
  await validation; assert.equal(host.preguntar('no'), null); host.dispose();
});
test('snapshots inmutables; remount sin persistencia ni historial previo', async () => {
  const f = await fixture(); f.open(); const command = f.host.preguntar('uno');
  const before = f.host.getSnapshot(); assert.ok(Object.isFrozen(before));
  assert.ok(Object.isFrozen(before.messages)); assert.ok(Object.isFrozen(before.messages[0]));
  assert.equal(f.host.respuesta(command, 'respuesta'), true);
  assert.equal(before.messages.length, 1); f.host.dispose();
  const next = new ChatHost(f.auth); assert.equal(next.getSnapshot().messages.length, 0); next.dispose();
});
test('AuthContext expone subscribe real; root monta provider sin integrar navegación ni HTTP', () => {
  const auth = fs.readFileSync('src/auth/AuthContext.tsx', 'utf8');
  assert.match(auth, /subscribeSesion: controller\.subscribe/);
  const root = fs.readFileSync('App.tsx', 'utf8');
  assert.match(root, /<AuthProvider>\s*<ChatHostProvider>/);
  assert.match(root, /<AppNavigator\s*\/>/);
  for (const file of ['src/lib/ChatHost.ts', 'src/lib/ChatHostContext.tsx']) {
    assert.doesNotMatch(fs.readFileSync(file, 'utf8'), /fetch\(|console\.|AsyncStorage|SecureStore|setItem|localStorage/);
  }
});
test('provider ejecuta setup-cleanup-setup con Auth real y funciones estables', async () => {
  const f = await fixture(); f.host.dispose();
  let value = null, effect, dependencies;
  const context = { Provider: 'provider' };
  const react = {
    createContext: () => context, useContext: () => value,
    useState: init => [init()],
    useSyncExternalStore: (subscribe, getSnapshot) => {
      subscribe(() => { value = getSnapshot(); });
      return getSnapshot();
    },
    useEffect: (setup, deps) => { effect = setup; dependencies = deps; },
  };
  const exports = {};
  vm.runInNewContext(ts.transpileModule(fs.readFileSync('src/lib/ChatHostContext.tsx', 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
  }).outputText, { exports, require: name => {
    if (name === 'react') return react;
    if (name === 'react/jsx-runtime') return { jsx: (type, props) => ({ type, props }) };
    if (name === '../auth/AuthContext') return { useAuth: () => f.auth };
    if (name === './ChatHost') return { ChatHost };
    throw Error(name);
  } });
  const tree = exports.ChatHostProvider({ children: 'existing-navigation' });
  assert.equal(tree.props.children, 'existing-navigation');
  assert.equal(tree.props.value, null); assert.equal(f.listeners(), 0);
  assert.equal(dependencies[3], f.auth.subscribeSesion);
  const cleanup = effect(); assert.equal(f.listeners(), 1);
  const old = value; f.open('A', old); const command = old.preguntar('uno');
  cleanup(); assert.equal(f.listeners(), 0);
  const cleanupNext = effect(); assert.equal(f.listeners(), 1);
  assert.notEqual(value, old); assert.equal(value.getSnapshot().messages.length, 0);
  assert.equal(old.respuesta(command, 'late'), false);
  cleanupNext(); assert.equal(f.listeners(), 0);
});
