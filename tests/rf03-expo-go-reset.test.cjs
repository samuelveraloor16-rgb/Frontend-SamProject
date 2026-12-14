const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const ts = require('typescript');
const exportsTS = {};
vm.runInNewContext(ts.transpileModule(fs.readFileSync('src/lib/resetLink.ts', 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
}).outputText, { exports: exportsTS, URL });
const { resolveExpoGoResetBase, parseResetLink, ResetLinkCoordinator } = exportsTS;
// Dominio reservado, sin datos operativos ni credenciales reales.
const context = { development: true, executionEnvironment: 'storeClient', expoVersion: '58.0.0', hostUri: 'metro.example.invalid:8081' };
const base = resolveExpoGoResetBase(context);
const token = 'ab'.repeat(32);
const link = `${base}?token=${token}`;

test('manifest actual produce exp y ruta /--/reset exactos; token hex solo en memoria', () => {
  assert.equal(base, 'exp://metro.example.invalid:8081/--/reset');
  assert.equal(parseResetLink(link, base).token, token);
  assert.equal(parseResetLink(`${base}?token=${token.toUpperCase()}`, base).token, token.toUpperCase());
  assert.equal(resolveExpoGoResetBase({ ...context, hostUri: '[::1]:8081' }), 'exp://[::1]:8081/--/reset');
});

for (const [name, override] of [
  ['producción', { development: false }], ['standalone', { executionEnvironment: 'standalone' }],
  ['bare', { executionEnvironment: 'bare' }], ['dev client sin Expo Go', { expoVersion: null }],
  ['versión ausente', { expoVersion: '' }], ['manifest ausente', { hostUri: undefined }],
]) test(`exp bloqueado: ${name}; samproject conservado`, () => {
  const destination = resolveExpoGoResetBase({ ...context, ...override });
  assert.equal(destination, null);
  assert.equal(parseResetLink(link, destination), null);
  assert.equal(parseResetLink(`samproject://reset?token=${token}`, destination).token, token);
});

for (const hostUri of [
  '', null, 8081, 'https://metro.example.invalid:8081', 'user@metro.example.invalid:8081',
  'metro.example.invalid:8081/path', 'metro.example.invalid:8081?token=x',
  'metro.example.invalid:8081#reset', 'metro.example.invalid:08081', 'metro.example.invalid:99999',
  'metro.example.invalid:8081/', 'metro.example.invalid:8081\\other', 'metro.example.invalid:8081\n',
  ' metro.example.invalid:8081', 'metro..example.invalid:8081', 'metro.example.invalid.:8081',
  'METRO.example.invalid:8081', '%6detro.example.invalid:8081',
]) test(`manifest no canónico rechazado (${String(hostUri)})`, () => {
  assert.equal(resolveExpoGoResetBase({ ...context, hostUri }), null);
});

for (const destination of [
  'exp://otro.example.invalid:8081/--/reset', 'exp://metro.example.invalid:8082/--/reset',
  'exps://metro.example.invalid:8081/--/reset', 'http://metro.example.invalid:8081/--/reset',
  'https://metro.example.invalid:8081/--/reset', 'exp://metro.example.invalid:8081/reset',
  `${base}/`, `${base}/nested`, `${base}Other`, 'exp://metro.example.invalid:8081/--//reset',
  'exp://metro.example.invalid:8081/--/RESET', 'exp://metro.example.invalid:8081/--/%72eset',
  'exp://metro.example.invalid:8081/a/../--/reset', 'exp://metro.example.invalid:8081/--/reset/../reset',
  'exp://user@metro.example.invalid:8081/--/reset', 'exp://metro.example.invalid:08081/--/reset',
  'exp://metro.example.invalid:8081.evil.invalid/--/reset',
]) test(`origen/esquema/ruta ajenos rechazados (${destination})`, () => {
  assert.equal(parseResetLink(`${destination}?token=${token}`, base), null);
});

for (const suffix of [
  '', '?token=', '?token=xyz', `?token=${'a'.repeat(63)}`, `?token=${'a'.repeat(65)}`,
  `?token=${token}&token=${token}`, `?token=${token}&other=1`, `?other=1&token=${token}`,
  `?token[]=${token}`, `?token[value]=${token}`, `?token=${token}#fragment`, `#token=${token}`,
  `?redirect=${encodeURIComponent(`samproject://reset?token=${token}`)}`, `?%74oken=${token}`,
  `?token=%61${token.slice(1)}`, `?token=${token}\n`, `?token=${token}\r\n`, `?token=${token}%00`,
  `?token=${token}?token=${token}`, '?token=%ZZ',
]) test(`query inválida no entrega token (${suffix ? suffix.slice(0, 18) : 'ausente'})`, () => {
  assert.equal(parseResetLink(`${base}${suffix}`, base)?.token, null);
  assert.equal(parseResetLink(`samproject://reset${suffix}`, base)?.token, null);
});

test('exp nunca se habilita sin política manifest; ningún origen HTTP de API es un destino', () => {
  assert.equal(parseResetLink(link), null);
  assert.equal(parseResetLink(`https://api.example.invalid/reset?token=${token}`, base), null);
});

test('coordinador conserva dedupe, enlace caliente sobre inicial y callbacks obsoletos', () => {
  const c = new ResetLinkCoordinator(base);
  const first = c.receive(link);
  assert.equal(c.receive(link), first);
  const next = c.receive(`${base}?token=${'cd'.repeat(32)}`);
  assert.notEqual(next.id, first.id);
  assert.equal(c.receive(link, true), next);
  assert.equal(c.discard(first.id), next);
  assert.equal(c.close(first.id), next);
  assert.equal(c.receive('exp://otro.example.invalid:8081/--/reset?token=' + token), next);
  assert.equal(c.discard(next.id).token, null);
  assert.equal(c.close(next.id), null);
});

test('navegador usa la misma política para cold/hot y coordinador sin parámetros de navegación', () => {
  const src = fs.readFileSync('src/navigation/AppNavigator.tsx', 'utf8');
  assert.match(src, /development: __DEV__/);
  assert.match(src, /expoVersion: Constants.expoVersion, hostUri: Constants.expoConfig\?\.hostUri/);
  assert.equal((src.match(/parseResetLink\(url, expoGoResetBase\)/g) ?? []).length, 3);
  assert.match(src, /new ResetLinkCoordinator\(expoGoResetBase\)/);
  assert.doesNotMatch(src, /prefixes:.*exp:\/\//);
});

function navigatorHarness(development) {
  const slots = [], effects = [], listeners = new Set(); let cursor = 0, initialResolve;
  const initial = new Promise(resolve => { initialResolve = resolve; });
  const jsx = (type, props) => ({ type, props });
  const deps = {
    react: {
      useRef(value) { const i = cursor++; return slots[i] ??= { current: value }; },
      useState(value) { const i = cursor++; if (!(i in slots)) slots[i] = typeof value === 'function' ? value() : value; return [slots[i], next => { slots[i] = next; }]; },
      useEffect(effect) { const i = cursor++; if (!(i in slots)) { slots[i] = true; effects.push(effect); } },
    },
    'react/jsx-runtime': { jsx, jsxs: jsx },
    'react-native': { View: 'View', Linking: {
      getInitialURL: () => initial,
      addEventListener: (_name, cb) => { listeners.add(cb); return { remove: () => listeners.delete(cb) }; },
    } },
    '@react-navigation/native': { NavigationContainer: 'Navigation', createNavigationContainerRef: () => ({}) },
    '@react-navigation/native-stack': { createNativeStackNavigator: () => ({ Navigator: 'Stack', Screen: 'Screen' }) },
    '@react-navigation/bottom-tabs': { createBottomTabNavigator: () => ({}) },
    '@expo/vector-icons': {},
    'expo-constants': { __esModule: true, default: { executionEnvironment: 'storeClient', expoVersion: '58.0.0', expoConfig: { hostUri: context.hostUri } } },
    '../lib/resetLink': exportsTS,
    '../auth/AuthContext': { useAuth: () => ({ estado: 'no-autenticado', push: { setNavigator() {} }, capturarSesion: () => null }) },
    '../theme/colors': { colors: {} },
  };
  const nav = {};
  vm.runInNewContext(ts.transpileModule(fs.readFileSync('src/navigation/AppNavigator.tsx', 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, jsx: ts.JsxEmit.ReactJSX },
  }).outputText, { exports: nav, __DEV__: development, require: name => {
    if (name in deps) return deps[name];
    if (name.startsWith('../screens/') || name.startsWith('../components/')) return new Proxy({}, { get: (_obj, key) => key });
    throw Error(name);
  } });
  const render = () => { cursor = 0; return nav.AppNavigator(); };
  return { render, mount() { const result = render(); effects.splice(0).forEach(effect => effect()); return result; },
    resolve: initialResolve, hot(url) { for (const cb of listeners) cb({ url }); } };
}
const find = (tree, type) => !tree || typeof tree !== 'object' ? null : Array.isArray(tree)
  ? tree.map(node => find(node, type)).find(Boolean) : tree.type === type ? tree : find(tree.props?.children, type);

test('AppNavigator real con fronteras simuladas procesa enlace frío fuera de navegación', async () => {
  const h = navigatorHarness(true); const tree = h.mount();
  h.resolve(link); await Promise.resolve(); await Promise.resolve();
  assert.equal(find(h.render(), 'ResetScreen').props.token, token);
  assert.equal(await tree.props.linking.getInitialURL(), null);
  let forwarded = 0; const cleanup = tree.props.linking.subscribe(() => forwarded++);
  h.hot(link); assert.equal(forwarded, 0); cleanup();
});

test('AppNavigator conserva caliente sobre frío, descarta callbacks antiguos y no acepta otro origen', async () => {
  const h = navigatorHarness(true); h.mount(); h.hot(link);
  const old = find(h.render(), 'ResetScreen');
  h.hot(`${base}?token=${'cd'.repeat(32)}`);
  h.resolve(link); await Promise.resolve(); await Promise.resolve();
  old.props.descartar(); old.props.cerrar();
  h.hot(`exp://otro.example.invalid:8081/--/reset?token=${token}`);
  const current = find(h.render(), 'ResetScreen');
  assert.equal(current.props.token, 'cd'.repeat(32));
  current.props.descartar(); assert.equal(find(h.render(), 'ResetScreen').props.token, null);
  current.props.cerrar(); assert.equal(find(h.render(), 'ResetScreen'), undefined);
});

test('AppNavigator producción ignora exp aun con manifest y mantiene samproject', async () => {
  const h = navigatorHarness(false); h.mount(); h.resolve(link);
  await Promise.resolve(); await Promise.resolve(); h.hot(link);
  assert.equal(find(h.render(), 'ResetScreen'), undefined);
  h.hot(`samproject://reset?token=${token}`);
  assert.equal(find(h.render(), 'ResetScreen').props.token, token);
});
