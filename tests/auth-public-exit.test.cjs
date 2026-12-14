const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const ts = require('typescript');
const { QueryClient } = require('@tanstack/react-query');

function load(file, requireModule) {
  const exports = {};
  vm.runInNewContext(ts.transpileModule(fs.readFileSync(file, 'utf8'), { compilerOptions: {
    module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX,
  } }).outputText, { exports, require: requireModule, Error, Promise, __DEV__: false });
  return exports;
}
const { SessionController } = load('src/auth/SessionController.ts', name => { throw Error(name); });
const deferred = () => { let resolve, reject; const promise = new Promise((a, b) => { resolve = a; reject = b; }); return { promise, resolve, reject }; };
const settle = () => new Promise(resolve => setImmediate(resolve));
function fixture({ token = 'synthetic-test-only', failDelete = false } = {}) {
  const items = new Map([['unrelated.setting', 'keep']]);
  if (token) items.set('samproject.accessToken', token);
  const writes = [], reads = [], profile = [];
  let remote = 0, deletes = failDelete;
  // Original storage code; ONLY the SecureStore native boundary is simulated.
  const storage = load('src/api/tokenStorage.ts', name => {
    assert.equal(name, 'expo-secure-store');
    return {
      getItemAsync: async key => { reads.push(key); return items.get(key) ?? null; },
      setItemAsync: async (key, value) => { writes.push(['set', key]); items.set(key, value); },
      deleteItemAsync: async key => { writes.push(['delete', key]); if (deletes) throw Error('storage unavailable'); items.delete(key); },
    };
  });
  const cache = new QueryClient({ defaultOptions: { queries: { gcTime: Infinity } } });
  const controller = new SessionController({
    ...storage,
    perfil: () => { const next = deferred(); profile.push(next); return next.promise; },
    logout: async () => { remote++; },
    login: async () => assert.fail('No login'), registro: async () => assert.fail('No registro'),
    clearCache: () => cache.clear(), status: error => error.statusCode,
    storageCritical: error => error instanceof storage.SecureStorageError && error.critical,
  });
  return { controller, storage, cache, items, writes, reads, profile,
    remote: () => remote, allowDelete: () => { deletes = false; },
    async offline() {
      const boot = controller.bootstrap(); await settle();
      profile[0].reject({ statusCode: 0 }); await boot;
    },
  };
}

// Hooks and host elements simulated: executes AppNavigator, not a native renderer.
function navigator(controller) {
  let slots = [], cursor = 0, exits = 0;
  const jsx = (type, props) => ({ type, props });
  const react = {
    useEffect() {},
    useRef(initial) { const i = cursor++; return slots[i] ??= { current: initial }; },
    useState(initial) { const i = cursor++; if (!(i in slots)) slots[i] = typeof initial === 'function' ? initial() : initial; return [slots[i], value => { slots[i] = value; }]; },
  };
  const screens = new Proxy({}, { get: (_target, key) => key });
  const { AppNavigator } = load('src/navigation/AppNavigator.tsx', name => {
    if (name === 'react') return react;
    if (name === 'react/jsx-runtime') return { jsx, jsxs: jsx, Fragment: 'Fragment' };
    if (name === 'react-native') return { View: 'View', Text: 'Text', Image: 'Image', ActivityIndicator: 'ActivityIndicator', Linking: {} };
    if (name === '@react-navigation/native') return { NavigationContainer: 'NavigationContainer', createNavigationContainerRef: () => ({}) };
    if (name === '@react-navigation/native-stack') return { createNativeStackNavigator: () => ({ Navigator: 'Stack', Screen: 'Screen' }) };
    if (name === '@react-navigation/bottom-tabs') return { createBottomTabNavigator: () => ({}) };
    if (name === '@expo/vector-icons') return {};
    if (name === 'expo-constants') return { __esModule: true, default: {} };
    if (name === '../auth/AuthContext') return { useAuth: () => ({ ...controller.getSnapshot(),
      revalidar: controller.revalidar, reintentarBorrado: controller.retryCleanup,
      salirLocal: async message => { exits++; await controller.salirLocal(message); },
      capturarSesion: controller.capturarSesion, esSesionActual: controller.esSesionActual, push: {},
    }) };
    if (name === '../lib/resetLink') return { ResetLinkCoordinator: class {}, resolveExpoGoResetBase: () => null };
    if (name === '../theme/colors') return { colors: {} };
    if (name === '../components/PrimaryButton') return { PrimaryButton: 'PrimaryButton' };
    if (name.startsWith('../screens/')) return screens;
    if (name.endsWith('.png')) return 'logo';
    throw Error(name);
  });
  return { render: () => { cursor = 0; return AppNavigator(); }, exits: () => exits };
}
function nodes(tree) {
  if (!tree || typeof tree !== 'object') return [];
  return Array.isArray(tree) ? tree.flatMap(nodes) : [tree, ...nodes(tree.props?.children)];
}
const button = (tree, title) => nodes(tree).find(n => n.type === 'PrimaryButton' && n.props.titulo === title);
const routes = tree => nodes(tree).filter(n => n.type === 'Screen').map(n => n.props.name);
const exitTitle = 'Abandonar sesión local y volver al acceso';
function noPrivate(tree) { assert.equal(routes(tree).includes('Principal'), false); }

test('sin token: acceso público sin API ni borrado', async () => {
  const f = fixture({ token: null }); await f.controller.bootstrap();
  assert.equal(f.profile.length, 0); assert.equal(f.writes.length, 0);
  assert.equal(f.controller.getSnapshot().estado, 'no-autenticado');
  assert.deepEqual(routes(navigator(f.controller).render()), ['Acceso', 'Registro', 'Recuperar', 'AceptarInvitacion']);
});

test('offline conserva credencial sin privados ni borrado automático; UI advierte y ofrece reintento', async () => {
  const f = fixture(); await f.offline();
  assert.equal(f.controller.getSnapshot().estado, 'error-validacion');
  assert.equal(f.controller.getSnapshot().usuario, null); assert.ok(f.storage.getToken());
  assert.equal(f.writes.length, 0); assert.equal(f.remote(), 0);
  const tree = navigator(f.controller).render(); noPrivate(tree);
  assert.ok(button(tree, exitTitle));
  assert.ok(nodes(tree).some(n => typeof n.props?.children === 'string' && /no invalida sesiones en el servidor/.test(n.props.children)));
  button(tree, 'Reintentar').props.onPress(); await settle();
  assert.equal(f.profile.length, 2); assert.equal(f.writes.length, 0);
  f.profile[1].reject({ statusCode: 0 }); await settle();
});

test('click explícito: salida única, bearer retirado, cache real limpia, solo claves auth y sin logout remoto', async () => {
  const f = fixture(); await f.offline();
  f.cache.setQueryData(['private-user'], { private: true });
  f.cache.getMutationCache().build(f.cache, { mutationKey: ['private-write'] });
  const ui = navigator(f.controller), click = button(ui.render(), exitTitle).props.onPress;
  click(); click();
  assert.equal(ui.exits(), 1);
  assert.equal(f.storage.getToken(), null);
  assert.equal(f.controller.getSnapshot().estado, 'borrando');
  assert.equal(f.cache.getQueryCache().getAll().length, 0);
  assert.equal(f.cache.getMutationCache().getAll().length, 0);
  noPrivate(ui.render()); assert.equal(button(ui.render(), exitTitle), undefined);
  await settle();
  assert.equal(f.controller.getSnapshot().estado, 'no-autenticado');
  assert.deepEqual([...f.items], [['unrelated.setting', 'keep']]);
  assert.deepEqual(f.writes, [['set', 'samproject.pendingCleanup'], ['delete', 'samproject.accessToken'], ['delete', 'samproject.pendingCleanup']]);
  assert.equal(f.remote(), 0); assert.equal(f.profile.length, 1);
  assert.deepEqual(routes(ui.render()), ['Acceso', 'Registro', 'Recuperar', 'AceptarInvitacion']);
  assert.match(f.controller.getSnapshot().aviso, /Inicia sesión/);
});

test('fallo SecureStore al salir bloquea público y privados; reintento conserva limpieza confirmada', async () => {
  const f = fixture({ failDelete: true }); await f.offline();
  const ui = navigator(f.controller); button(ui.render(), exitTitle).props.onPress(); await settle();
  assert.equal(f.controller.getSnapshot().estado, 'error-borrado');
  assert.equal(f.storage.getToken(), null); assert.equal(f.items.has('samproject.accessToken'), true);
  assert.deepEqual(routes(ui.render()), []); assert.equal(button(ui.render(), exitTitle), undefined);
  f.allowDelete(); button(ui.render(), 'Reintentar').props.onPress(); await settle();
  assert.equal(f.controller.getSnapshot().estado, 'no-autenticado');
  assert.equal(routes(ui.render())[0], 'Acceso'); assert.equal(f.remote(), 0);
});

test('perfil tardío tras salida local no reautentica ni restaura datos', async () => {
  const f = fixture(); await f.offline();
  const ui = navigator(f.controller), staleClick = button(ui.render(), exitTitle).props.onPress;
  const validating = f.controller.revalidar(); await settle();
  staleClick(); await settle();
  f.profile[1].resolve({ id: 'synthetic-user', nombre: 'Synthetic' }); await validating;
  assert.equal(f.controller.getSnapshot().estado, 'no-autenticado');
  assert.equal(f.controller.getSnapshot().usuario, null); assert.equal(f.storage.getToken(), null);
  assert.equal(routes(ui.render())[0], 'Acceso'); assert.equal(f.remote(), 0);
});

test('401 vigente sigue limpiando credencial y volviendo al acceso', async () => {
  const f = fixture(); const boot = f.controller.bootstrap(); await settle();
  f.profile[0].reject({ statusCode: 401 }); await boot;
  assert.equal(f.controller.getSnapshot().estado, 'no-autenticado');
  assert.equal(f.storage.getToken(), null); assert.match(f.controller.getSnapshot().aviso, /ya no es válida/);
  assert.equal(routes(navigator(f.controller).render())[0], 'Acceso'); assert.equal(f.remote(), 0);
});

test('401 tardío tras salida no cambia estado ni repite limpieza', async () => {
  const f = fixture(); await f.offline();
  const validating = f.controller.revalidar(); await settle();
  await f.controller.salirLocal('salida explícita'); const count = f.writes.length;
  f.profile[1].reject({ statusCode: 401 }); await validating;
  assert.equal(f.controller.getSnapshot().estado, 'no-autenticado');
  assert.equal(f.controller.getSnapshot().aviso, 'salida explícita'); assert.equal(f.writes.length, count);
});

test('wiring Auth conserva QueryClient.clear y callback local original; botón compartido accesible y multilínea', () => {
  const auth = fs.readFileSync('src/auth/AuthContext.tsx', 'utf8');
  assert.match(auth, /clearCache: \(\) => queryClient.clear\(\)/);
  assert.match(auth, /salirLocal: controller.salirLocal/);
  const source = fs.readFileSync('src/components/PrimaryButton.tsx', 'utf8');
  assert.match(source, /accessibilityRole="button"/); assert.match(source, /accessibilityLabel=\{titulo\}/);
  assert.match(source, /minHeight: 52/); assert.match(source, /flexShrink: 1/);
});
