// API/guardas reales, fetch ficticio; JSX/hooks instrumentados, no renderer nativo ni datos reales.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');
const { QueryClient } = require('@tanstack/react-query');
const plain = v => JSON.parse(JSON.stringify(v));
const tick = () => new Promise(r => setImmediate(r));
const defer = () => { let resolve, reject; const promise = new Promise((a, b) => { resolve = a; reject = b; }); return { promise, resolve, reject }; };
function loader(deps = {}, globals = {}) {
  const cache = new Map();
  function load(file) {
    file = path.normalize(file); if (cache.has(file)) return cache.get(file);
    const exports = {};
    vm.runInNewContext(ts.transpileModule(fs.readFileSync(file, 'utf8'), { compilerOptions: {
      module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX,
    } }).outputText, { exports, Error, URLSearchParams, AbortController, setTimeout, clearTimeout,
      require: name => {
        if (name in deps) return deps[name];
        if (name === './config') return { API_BASE_URL: 'https://fixture.invalid/api/v1' };
        if (name === './tokenStorage') return { getToken: () => null, getTokenVersion: () => 1 };
        const base = path.join(path.dirname(file), name);
        if (name.startsWith('.')) return load(fs.existsSync(base + '.ts') ? base + '.ts' : base + '.tsx');
        throw Error('Unexpected dependency ' + name);
      }, ...globals }); cache.set(file, exports); return exports;
  }
  return load;
}
const row = (id = 'inv-A', name = 'Equipo de prueba') => ({ id, email: 'fixture@example.invalid', rol: 'MIEMBRO',
  estado: 'PENDIENTE', espacio: { id: 'esp-A', nombre: name }, expiraEn: '2026-12-20T00:00:00.000Z', creadoEn: '2026-12-10T00:00:00.000Z' });
const page = (datos = [row()], pagina = 1, tamanoPagina = 20, total = 21) => ({ datos,
  meta: { pagina, tamanoPagina, total, totalPaginas: total === 0 ? 0 : Math.ceil(total / tamanoPagina) } });
function apiFixture() {
  const calls = []; let status = 200, value = page(), user = 'A', version = 1, unauthorized = 0;
  const load = loader({ './config': { API_BASE_URL: 'https://fixture.invalid/api/v1' },
    './tokenStorage': { getToken: () => user ? `fixture-${user}` : null, getTokenVersion: () => version } }, {
    fetch: async (url, options) => { calls.push({ url, options }); return { status, ok: status >= 200 && status < 300,
      headers: { get: () => null }, text: async () => JSON.stringify(value) }; },
  });
  const client = load('src/api/client.ts');
  client.setUnauthorizedHandler(() => { unauthorized++; user = null; version++; });
  return { api: load('src/api/invitaciones.ts'), spaces: load('src/api/espacios.ts'), client, calls,
    set: (s, v) => { status = s; value = v; }, user: u => { user = u; version++; }, unauthorized: () => unauthorized };
}
for (const kind of ['recibidas', 'enviadas']) test(`GET ${kind} paginado: JWT actual, sin selectores ni body, total literal y proyección segura`, async () => {
  const f = apiFixture(), input = page([{ ...row(), token: 'SHOULD_NOT_SURVIVE' }], 2, 20, 57); f.set(200, input);
  const result = await f.api.listarInvitaciones(kind, 2, 20);
  assert.equal(f.calls[0].url, `https://fixture.invalid/api/v1/invitaciones/${kind}?page=2&pageSize=20`);
  assert.equal(f.calls[0].options.method, 'GET'); assert.equal(f.calls[0].options.body, undefined);
  assert.equal(f.calls[0].options.headers.Authorization, 'Bearer fixture-A');
  assert.equal(f.calls[0].options.headers['Cache-Control'], 'no-store');
  assert.equal(result.meta.total, 57); assert.equal(result.datos.length, 1); assert.equal(result.datos[0].token, undefined);
});
for (const args of [['otra', 1, 20], ['recibidas', 0, 20], ['recibidas', 1, 101], ['enviadas', 1.5, 20]]) {
  test('paginación/selector inválidos no emiten requests', async () => { const f = apiFixture(); await assert.rejects(f.api.listarInvitaciones(...args)); assert.equal(f.calls.length, 0); });
}
for (const mutate of [v => { v.meta.total = -1; }, v => { v.meta.pagina = 2; }, v => { v.datos[0].estado = 'ACEPTADA'; },
  v => { v.datos[0].rol = 'SUPERADMIN'; }, v => { v.datos[0].espacio = null; }, v => { v.datos[0].expiraEn = 'bad'; }]) {
  test('DTO inválido no inventa pendientes/contador', async () => { const f = apiFixture(), v = page(); mutate(v); f.set(200, v); await assert.rejects(f.api.listarInvitaciones('recibidas'), e => e.statusCode === 502); });
}
test('aceptar/rechazar usan ID codificado y POST sin body ni identidad/rol', async () => {
  const f = apiFixture(); f.set(200, { espacio: { id: 'esp-A', nombre: 'Equipo', miRol: 'ADMINISTRADOR' }, mensaje: 'Invitación aceptada' });
  const result = await f.api.aceptarInvitacionInterna('id/seguro'); assert.equal(result.espacio.miRol, 'ADMINISTRADOR');
  f.user('B'); f.set(200, { mensaje: 'Invitación rechazada' }); await f.api.rechazarInvitacionInterna('inv-B');
  assert.match(f.calls[0].url, /id%2Fseguro\/aceptar$/); assert.match(f.calls[1].url, /inv-B\/rechazar$/);
  for (const c of f.calls) { assert.equal(c.options.method, 'POST'); assert.equal(c.options.body, undefined); }
  assert.equal(f.calls[1].options.headers.Authorization, 'Bearer fixture-B');
});
test('emisión existente conserva registered-only body y elimina extras del DTO', async () => {
  const f = apiFixture(); f.set(201, { id: 'inv-A', email: 'fixture@example.invalid', rol: 'MIEMBRO', expiraEn: row().expiraEn, token: 'hidden' });
  const result = await f.spaces.invitarMiembro('esp-A', { email: 'fixture@example.invalid', rol: 'MIEMBRO' });
  assert.deepEqual(JSON.parse(f.calls[0].options.body), { email: 'fixture@example.invalid', rol: 'MIEMBRO' });
  assert.equal(result.token, undefined);
});
for (const status of [400, 401, 403, 404, 409, 429, 503]) test(`errores HTTP${status}: cliente no reintenta ni oculta status, 401 invalida sesión`, async () => {
  const f = apiFixture(); f.set(status, { message: 'fixture', error: 'FixtureError' });
  await assert.rejects(f.api.aceptarInvitacionInterna('inv-A'), e => e.statusCode === status);
  assert.equal(f.calls.length, 1); assert.equal(f.unauthorized(), status === 401 ? 1 : 0);
});
test('sin JWT se preserva 401 y no se fabrica Authorization', async () => {
  const f = apiFixture(); f.user(null); f.set(401, { message: 'Unauthorized' });
  await assert.rejects(f.api.listarInvitaciones('recibidas'), e => e.statusCode === 401);
  assert.equal(f.calls[0].options.headers.Authorization, undefined);
});

function logic() { return loader()('src/lib/invitaciones.ts'); }
const stamp = { usuarioId: 'A', generation: 1, tokenVersion: 1 };
test('cache de aceptar invalida invitaciones de la cuenta, espacios/detalle/proyectos sin inventar rol ni membresía', async () => {
  const l = logic(), q = new QueryClient();
  const a = [...l.invitacionesKey(stamp), 'recibidas', 1, 1], b = [...l.invitacionesKey({ ...stamp, usuarioId: 'B' }), 'recibidas', 1, 1];
  for (const key of [a, b, ['espacios', 'lista'], ['espacio', 'esp-A'], ['proyectos', 'esp-A']]) q.setQueryData(key, { fixture: true });
  await l.refrescarTrasInvitacion(q, stamp, () => true, 'esp-A');
  for (const key of [a, ['espacios', 'lista'], ['espacio', 'esp-A'], ['proyectos', 'esp-A']]) assert.equal(q.getQueryState(key).isInvalidated, true);
  assert.equal(q.getQueryState(b).isInvalidated, false); assert.deepEqual(q.getQueryData(['espacio', 'esp-A']), { fixture: true }); q.clear();
});
test('rechazar/emisión refrescan sólo invitaciones sin crear/alterar membresías', async () => {
  const l = logic(), calls = [];
  await l.refrescarTrasInvitacion({ cancelQueries: async arg => calls.push(['cancel', arg]), invalidateQueries: async arg => calls.push(['invalidate', arg]) }, stamp, () => true);
  assert.equal(calls.length, 2); assert.deepEqual(plain(calls[1][1].queryKey), ['invitaciones', 'A', 1, 1]);
});
test('cambio cuenta durante cancelación no invalida caché de otra sesión', async () => {
  const l = logic(), wait = defer(), calls = []; let current = true;
  const p = l.refrescarTrasInvitacion({ cancelQueries: () => wait.promise, invalidateQueries: async () => calls.push('invalidate') }, stamp, () => current, 'esp-A');
  current = false; wait.resolve(); await p; assert.deepEqual(calls, []);
});
test('cerrojo síncrono evita duplicados mientras aceptar/rechazar está pendiente', async () => {
  const { OperacionInvitacion } = logic(), op = new OperacionInvitacion(() => true), wait = defer(); let posts = 0, refresh = 0;
  const run = () => { posts++; return wait.promise; };
  const p = op.ejecutar(run, async () => { refresh++; }, 'Aceptada', async () => {});
  assert.equal(await op.ejecutar(run, async () => {}, 'Duplicada', async () => {}), false);
  wait.resolve({}); assert.equal(await p, true); assert.equal(posts, 1); assert.equal(refresh, 1); assert.equal(op.getSnapshot().mensaje, 'Aceptada');
});
for (const event of ['logout', 'cuenta', 'desmontar', 'StrictMode']) test(`resultado tardío ${event}: sin UI ni invalidaciones de nueva cuenta`, async () => {
  const { OperacionInvitacion } = logic(), wait = defer(); let current = true, callbacks = 0;
  const op = new OperacionInvitacion(() => current), p = op.ejecutar(() => wait.promise, async () => { callbacks++; }, 'Éxito', async () => { callbacks++; });
  if (event === 'StrictMode') { op.cancelar(); op.activar(); } else if (event === 'desmontar') op.cancelar(); else current = false;
  wait.resolve({}); assert.equal(await p, false); assert.equal(callbacks, 0); assert.notEqual(op.getSnapshot().mensaje, 'Éxito');
});
for (const status of [400, 403, 404, 409, 0, 503]) test(`operación${status} muestra mensaje útil, refresca una vez y nunca repite POST`, async () => {
  const load = loader(), real = load('src/lib/invitaciones.ts'), Err = load('src/api/client.ts').ApiRequestError;
  const op = new real.OperacionInvitacion(() => true); let posts = 0, refresh = 0;
  await op.ejecutar(async () => { posts++; throw new Err(status, 'Error', ['PRIVATE']); }, async () => {}, 'Éxito', async () => { refresh++; }, true);
  assert.equal(posts, 1); assert.equal(refresh, 1); assert.equal(op.getSnapshot().exito, false);
  assert.ok(op.getSnapshot().mensaje); assert.doesNotMatch(op.getSnapshot().mensaje, /PRIVATE/);
});

// Árbol de elementos/hook lifecycle simulado para probar pantallas sin React Native instalado en Node.
function uiFixture(rootFile, options = {}) {
  const owners = new Map(), effects = [], alerts = [], requests = [], invalidated = [], navigated = [], focus = [], toasts = [];
  let owner, user = 'A', generation = 1, focused = true, queryError = null, roleFetching = false;
  const queryRecords = new Map(), wait = defer();
  const same = (a, b) => a && b && a.length === b.length && a.every((x, i) => x === b[i]);
  const react = {
    useState(init) { const o = owner, i = o.cursor++; if (!(i in o.states)) o.states[i] = typeof init === 'function' ? init() : init; return [o.states[i], x => { o.states[i] = typeof x === 'function' ? x(o.states[i]) : x; }]; },
    useRef(init) { const o = owner, i = o.cursor++; return o.refs[i] ||= { current: init }; },
    useMemo(fn, deps) { const o = owner, i = o.cursor++; if (!same(o.memos[i]?.deps, deps)) o.memos[i] = { value: fn(), deps }; return o.memos[i].value; },
    useCallback(fn, deps) { return react.useMemo(() => fn, deps); },
    useEffect(fn, deps) { const o = owner, i = o.cursor++; if (!same(o.effects[i]?.deps, deps)) effects.push(() => { o.effects[i]?.cleanup?.(); o.effects[i] = { deps, cleanup: fn() }; }); },
    useSyncExternalStore: (_sub, get) => get(),
  }; react.useLayoutEffect = react.useEffect;
  const current = s => !!s && user === s.usuarioId && generation === s.generation;
  const auth = { capturarSesion: () => user ? { usuarioId: user, generation, tokenVersion: generation } : null, esSesionActual: current,
    usuario: { id: 'A' } };
  const nav = { isFocused: () => focused, navigate: (...args) => navigated.push(args) };
  const queryClient = { cancelQueries: async () => {}, invalidateQueries: async arg => { invalidated.push(arg.queryKey); } };
  const coreLoad = loader({ './config': { API_BASE_URL: 'https://fixture.invalid' }, './tokenStorage': { getToken: () => 'fixture', getTokenVersion: () => generation } });
  const load = loader({ react,
    'react/jsx-runtime': { jsx: (type, props) => ({ type, props }), jsxs: (type, props) => ({ type, props }) },
    'react-native': { ...Object.fromEntries(['View', 'Text', 'Pressable', 'ScrollView', 'ActivityIndicator', 'RefreshControl', 'Modal', 'TextInput', 'FlatList', 'KeyboardAvoidingView'].map(x => [x, x])),
      Platform: { OS: 'android' },
      ToastAndroid: { SHORT: 0, show: (...args) => toasts.push(args) },
      AppState: { addEventListener: (_e, fn) => { focus.push(fn); return { remove() {} }; } },
      Alert: { alert: (...args) => alerts.push(args) } },
    '@react-navigation/native': { useNavigation: () => nav, useRoute: () => ({ params: { espacioId: 'esp-A' } }), useFocusEffect: fn => react.useEffect(fn, [fn]) },
    '@expo/vector-icons': { Ionicons: 'Ionicons' },
    '@tanstack/react-query': { useQueryClient: () => queryClient, useQuery: config => {
      if (config.queryKey[0] === 'espacio') return { data: { id: 'esp-A', nombre: 'Equipo', miRol: options.member ? 'MIEMBRO' : 'ADMINISTRADOR', totalMiembros: 1 }, isSuccess: true, isFetchedAfterMount: true, isFetching: roleFetching };
      if (config.queryKey[0] === 'proyectos') return { data: { datos: [] } };
      const key = JSON.stringify(config.queryKey); let record = queryRecords.get(key);
      if (!record) { record = { config, count: 0 }; queryRecords.set(key, record); }
      const data = page(options.empty ? [] : [row('inv-A', options.name || 'Equipo de prueba')], config.queryKey.at(-2), config.queryKey.at(-1), options.total ?? 37);
      const refetch = react.useMemo(() => async () => { record.count++; return {}; }, [key]);
      return { data: queryError ? undefined : data, isPending: !!options.loading, isError: !!queryError, error: queryError,
        isFetching: false, isRefetching: false, refetch };
    }, useMutation: () => ({}) },
    '../auth/AuthContext': { useAuth: () => auth },
    '../components/ScreenHeader': { ScreenHeader: 'ScreenHeader' },
    '../components/PickerModal': { PickerModal: 'PickerModal' },
    '../components/NombreEspacioForm': { NombreEspacioForm: 'NombreEspacioForm' },
    // El directorio RF07 tiene su propia suite; aquí se prueba el callback al modal previo.
    '../components/MiembrosEspacioSection': { MiembrosEspacioSection: ({ esAdmin, onInvitar }) => esAdmin
      ? { type: 'Pressable', props: { accessibilityLabel: 'Invitar miembros por correo', onPress: onInvitar } } : null },
    '../lib/useGuardaContexto': { useGuardaContexto: () => ({ capturar: () => () => user === 'A' }) },
    '../api/espacios': { invitarMiembro: (id, input) => { requests.push(['enviar', id, input]); return wait.promise; } },
    '../api/invitaciones': { listarInvitaciones: async () => page(),
      aceptarInvitacionInterna: id => { requests.push(['aceptar', id]); return wait.promise; },
      rechazarInvitacionInterna: id => { requests.push(['rechazar', id]); return wait.promise; } },
    '../api/client': coreLoad('src/api/client.ts'),
  });
  const Component = load(rootFile)[path.basename(rootFile).replace(/\.tsx$/, '')];
  function render(props = {}) {
    const seen = new Set();
    function run(type, p, key) {
      seen.add(key); const previous = owner; owner = owners.get(key) || { cursor: 0, states: [], refs: [], memos: [], effects: [] };
      owners.set(key, owner); owner.cursor = 0; const tree = type(p); owner = previous; return expand(tree, key);
    }
    function expand(node, key) {
      if (!node || typeof node !== 'object') return node;
      if (Array.isArray(node)) return node.map((x, i) => expand(x, key + ':' + i));
      if (typeof node.type === 'function') return run(node.type, node.props, key + '/' + node.type.name + ':' + (node.props?.key ?? ''));
      return { ...node, props: { ...node.props, children: expand(node.props?.children, key + '/children'),
        ...(node.props?.ListHeaderComponent ? { ListHeaderComponent: expand(node.props.ListHeaderComponent, key + '/header') } : {}) } };
    }
    const tree = run(Component, props, 'root');
    for (const [key, o] of owners) if (!seen.has(key)) { o.effects.forEach(x => x?.cleanup?.()); owners.delete(key); }
    effects.splice(0).forEach(fn => fn()); return tree;
  }
  return { render, alerts, requests, invalidated, navigated, queryRecords, wait, toasts,
    roleFetching: () => { roleFetching = true; },
    blur: () => { focused = false; }, switchUser: () => { user = 'B'; generation++; },
    logout: () => { user = null; generation++; },
    error: code => new (coreLoad('src/api/client.ts').ApiRequestError)(code, 'Error', ['PRIVATE']),
    fail: () => { queryError = new Error('PRIVATE'); }, foreground: () => focus.forEach(fn => fn('active')),
    cleanup: () => owners.forEach(o => o.effects.forEach(x => x?.cleanup?.())) };
}
function nodes(t) { return !t || typeof t !== 'object' ? [] : Array.isArray(t) ? t.flatMap(nodes) : [t, ...nodes(t.props?.children)]; }
function text(t) { return typeof t === 'string' || typeof t === 'number' ? String(t) : !t || typeof t !== 'object' ? '' : Array.isArray(t) ? t.map(text).join(' ') : text(t.props?.children); }
const button = (t, label) => nodes(t).find(x => x.type === 'Pressable' && (x.props.accessibilityLabel === label || text(x) === label));

test('Home badge usa meta.total37, no tamaño1; error no inventa cero y conserva acceso', () => {
  const f = uiFixture('src/components/InvitacionesAcceso.tsx', { total: 37 });
  assert.match(text(f.render()), /Recibidas pendientes: 37/);
  button(f.render(), 'Abrir invitaciones').props.onPress(); assert.deepEqual(f.navigated, [['Invitaciones']]);
  f.fail(); assert.match(text(f.render()), /No se pudo actualizar el total/); assert.doesNotMatch(text(f.render()), /pendientes: 0/); f.cleanup();
});
test('contador refresca al volver, foreground y pull de Inicio sin polling', async () => {
  const f = uiFixture('src/components/InvitacionesAcceso.tsx'); f.render();
  const record = [...f.queryRecords.values()][0]; assert.equal(record.count, 1);
  f.foreground(); assert.equal(record.count, 2); f.render({ revision: 1 }); assert.equal(record.count, 3);
  f.blur(); f.foreground(); assert.equal(record.count, 3); f.cleanup(); await tick();
});
test('recibidas: confirma, evita doble diálogo/POST, invalida espacios e invitaciones y abre espacio', async () => {
  const f = uiFixture('src/screens/InvitacionesScreen.tsx'); let tree = f.render();
  const accept = button(tree, 'Aceptar invitación a Equipo de prueba'); accept.props.onPress(); accept.props.onPress();
  assert.equal(f.alerts.length, 1); assert.equal(f.requests.length, 0);
  const confirm = f.alerts[0][2][1].onPress; confirm(); confirm(); assert.deepEqual(f.requests, [['aceptar', 'inv-A']]);
  f.wait.resolve({ espacio: { id: 'esp-A', nombre: 'Equipo', miRol: 'MIEMBRO' } }); await tick();
  assert.ok(f.invalidated.some(x => x[0] === 'espacios')); assert.ok(f.invalidated.some(x => x[0] === 'invitaciones'));
  tree = f.render(); assert.match(text(tree), /Invitación aceptada/); button(tree, 'Abrir espacio aceptado').props.onPress();
  assert.deepEqual(plain(f.navigated), [['Espacio', { espacioId: 'esp-A' }]]); f.cleanup();
});
test('rechazar confirmado refresca invitaciones sin membresía/espacios', async () => {
  const f = uiFixture('src/screens/InvitacionesScreen.tsx'); button(f.render(), 'Rechazar invitación a Equipo de prueba').props.onPress();
  f.alerts[0][2][1].onPress(); f.wait.resolve(); await tick();
  assert.equal(f.invalidated.some(x => x[0] === 'espacios'), false); assert.match(text(f.render()), /No te has unido/); f.cleanup();
});
test('cancelar confirmación no resuelve; enviadas pagina sin acciones y sólo correo necesario del destinatario', () => {
  const f = uiFixture('src/screens/InvitacionesScreen.tsx'); button(f.render(), 'Aceptar invitación a Equipo de prueba').props.onPress();
  f.alerts[0][2][0].onPress(); assert.equal(f.requests.length, 0);
  button(f.render(), 'Enviadas').props.onPress(); let tree = f.render();
  assert.match(text(tree), /Para:.*fixture@example.invalid/); assert.equal(button(tree, 'Aceptar invitación a Equipo de prueba'), undefined);
  button(tree, 'Siguiente').props.onPress(); tree = f.render(); assert.match(text(tree), /Página.*2/);
  assert.equal([...f.queryRecords.values()].some(r => r.config.queryKey.includes('enviadas') && r.config.queryKey.at(-2) === 2), true); f.cleanup();
});
for (const kind of ['empty', 'loading', 'error']) test(`pantalla ${kind} clara y sin datos anteriores`, () => {
  const f = uiFixture('src/screens/InvitacionesScreen.tsx', { empty: kind === 'empty', loading: kind === 'loading', total: 0 });
  if (kind === 'error') f.fail(); const tree = f.render();
  if (kind === 'loading') assert.ok(nodes(tree).some(x => x.type === 'ActivityIndicator'));
  else assert.match(text(tree), kind === 'empty' ? /No tienes invitaciones/ : /No pudimos cargar/);
  assert.doesNotMatch(text(tree), /PRIVATE/); f.cleanup();
});
test('nombres HTML/URL son texto RN literal, no se interpretan ni se abren enlaces', () => {
  const name = '<img src=x onerror=alert(1)> https://example.invalid'; const f = uiFixture('src/screens/InvitacionesScreen.tsx', { name });
  const tree = f.render(); assert.ok(nodes(tree).some(x => x.type === 'Text' && x.props.children === name));
  assert.equal(nodes(tree).some(x => ['WebView', 'HTML', 'a'].includes(x.type)), false); f.cleanup();
});
for (const event of ['cuenta', 'desmontar']) test(`confirmación/resultado tardíos ${event} no afectan la cuenta nueva`, async () => {
  const f = uiFixture('src/screens/InvitacionesScreen.tsx'); button(f.render(), 'Aceptar invitación a Equipo de prueba').props.onPress();
  const confirm = f.alerts[0][2][1].onPress;
  if (event === 'cuenta') { f.switchUser(); confirm(); assert.equal(f.requests.length, 0); }
  else { confirm(); f.cleanup(); f.wait.resolve({ espacio: { id: 'esp-A' } }); await tick(); assert.equal(f.invalidated.length, 0); }
  f.cleanup();
});
test('rutas reales y UI de emisión registrados-only sin demo, recepción no añade proyectos', () => {
  const nav = fs.readFileSync('src/navigation/AppNavigator.tsx', 'utf8'), home = fs.readFileSync('src/screens/HomeScreen.tsx', 'utf8');
  const space = fs.readFileSync('src/screens/EspacioScreen.tsx', 'utf8');
  assert.match(nav, /name="Invitaciones" component=\{InvitacionesScreen\}/); assert.match(home, /<InvitacionesAcceso revision=/);
  assert.match(space, /modalInvitar && <InvitarModal/); assert.match(space, /permitido=\{esAdmin\}/); assert.match(space, /cuenta ya registrada/); assert.doesNotMatch(space, /samproject:\/\/invitar/);
  assert.match(space, /useOperacionInvitacion/); assert.match(space, /key=\{`\$\{auth.usuario\?\.id\}:\$\{espacioId\}`\}/);
});
test('MIEMBRO no ve acción de invitar ni formulario; administrador sí', () => {
  const member = uiFixture('src/screens/EspacioScreen.tsx', { member: true });
  const admin = uiFixture('src/screens/EspacioScreen.tsx');
  // FlatList recibe el encabezado como prop: el árbol instrumentado lo presenta explícitamente.
  const header = f => nodes(f.render()).find(x => x.type === 'FlatList').props.ListHeaderComponent;
  assert.equal(button(header(member), 'Invitar miembros por correo'), undefined);
  assert.ok(button(header(admin), 'Invitar miembros por correo')); member.cleanup(); admin.cleanup();
});
test('formulario de envío normaliza correo, bloquea doble tap y actualiza sólo enviadas propias', async () => {
  const f = uiFixture('src/screens/EspacioScreen.tsx');
  const header = nodes(f.render()).find(x => x.type === 'FlatList').props.ListHeaderComponent;
  button(header, 'Invitar miembros por correo').props.onPress(); let tree = f.render();
  assert.match(text(tree), /cuenta ya registrada/); assert.match(text(tree), /No enviamos correos externos/);
  nodes(tree).find(x => x.props?.accessibilityLabel === 'Correo del invitado').props.onChangeText('  FIXTURE@EXAMPLE.INVALID  ');
  nodes(tree).find(x => x.type === 'PickerModal').props.onSeleccionar('ADMINISTRADOR');
  tree = f.render(); const send = button(tree, 'Enviar invitación'); send.props.onPress(); send.props.onPress();
  assert.equal(f.requests.length, 1);
  assert.deepEqual(plain(f.requests[0]), ['enviar', 'esp-A', { email: 'fixture@example.invalid', rol: 'ADMINISTRADOR' }]);
  assert.equal(button(f.render(), 'Enviar invitación').props.disabled, true);
  f.wait.resolve({ id: 'inv-A', expiraEn: row().expiraEn }); await tick();
  assert.equal(f.invalidated.some(x => x[0] === 'invitaciones'), true);
  tree = f.render();
  assert.equal(nodes(tree).some(x => x.props?.accessibilityLabel === 'Correo del invitado'), false);
  assert.deepEqual(f.toasts, [['Invitación enviada correctamente', 0]]);
  button(nodes(tree).find(x => x.type === 'FlatList').props.ListHeaderComponent, 'Invitar miembros por correo').props.onPress();
  tree = f.render();
  assert.equal(nodes(tree).find(x => x.props?.accessibilityLabel === 'Correo del invitado').props.value, '');
  assert.ok(nodes(tree).some(x => x.props?.accessibilityLabel === 'Rol de la invitación: Miembro'));
  f.cleanup();
});
test('queries por identidad/generación; cambio cuenta o logout no usa consultas de la cuenta anterior', async () => {
  const f = uiFixture('src/components/InvitacionesAcceso.tsx'); f.render();
  const old = [...f.queryRecords.values()][0].config; assert.equal(old.enabled, true);
  f.switchUser(); f.render();
  const records = [...f.queryRecords.values()]; assert.equal(records.length, 2);
  assert.deepEqual(plain(records[1].config.queryKey.slice(0, 4)), ['invitaciones', 'B', 2, 2]);
  await assert.rejects(old.queryFn({ signal: new AbortController().signal }), /Sesión no vigente/);
  f.logout(); f.render(); assert.equal([...f.queryRecords.values()].at(-1).config.enabled, false); f.cleanup();
});
for (const status of [403, 404, 409, 0]) test(`resolución pantalla${status}: mensaje seguro y refresh sin reenvío ni navegación`, async () => {
  const f = uiFixture('src/screens/InvitacionesScreen.tsx');
  button(f.render(), 'Aceptar invitación a Equipo de prueba').props.onPress(); f.alerts[0][2][1].onPress();
  f.wait.reject(f.error(status)); await tick(); const tree = f.render();
  assert.equal(f.requests.length, 1); assert.equal(f.navigated.length, 0);
  assert.equal(f.invalidated.some(x => x[0] === 'invitaciones'), true);
  assert.doesNotMatch(text(tree), /PRIVATE|Invitación aceptada/); f.cleanup();
});
for (const event of ['cerrar', 'cuenta', 'logout']) test(`emisión tardía tras ${event} no limpia otro borrador ni invalida otra cuenta`, async () => {
  const f = uiFixture('src/screens/EspacioScreen.tsx');
  button(nodes(f.render()).find(x => x.type === 'FlatList').props.ListHeaderComponent, 'Invitar miembros por correo').props.onPress();
  nodes(f.render()).find(x => x.props?.accessibilityLabel === 'Correo del invitado').props.onChangeText('fixture@example.invalid');
  button(f.render(), 'Enviar invitación').props.onPress();
  if (event === 'cerrar') button(f.render(), 'Cerrar').props.onPress(); else if (event === 'logout') f.logout(); else f.switchUser();
  f.wait.resolve({ id: 'inv-A', expiraEn: row().expiraEn }); await tick();
  assert.equal(f.invalidated.length, 0); assert.equal(f.requests.length, 1); assert.equal(f.toasts.length, 0); f.cleanup();
});

for (const status of [400, 403, 409, 0]) test(`emisión ${status}: conserva modal/correo/rol y no anuncia éxito`, async () => {
  const f = uiFixture('src/screens/EspacioScreen.tsx');
  button(nodes(f.render()).find(x => x.type === 'FlatList').props.ListHeaderComponent, 'Invitar miembros por correo').props.onPress();
  let tree = f.render();
  nodes(tree).find(x => x.props?.accessibilityLabel === 'Correo del invitado').props.onChangeText('fixture@example.invalid');
  nodes(tree).find(x => x.type === 'PickerModal').props.onSeleccionar('ADMINISTRADOR');
  button(f.render(), 'Enviar invitación').props.onPress();
  f.wait.reject(f.error(status)); await tick(); tree = f.render();
  assert.equal(nodes(tree).find(x => x.props?.accessibilityLabel === 'Correo del invitado').props.value, 'fixture@example.invalid');
  assert.ok(nodes(tree).some(x => x.props?.accessibilityLabel === 'Rol de la invitación: Administrador'));
  assert.equal(f.toasts.length, 0); assert.equal(f.requests.length, 1);
  assert.match(text(tree), status === 400 ? /Comprueba el correo/ : status === 403 ? /No tienes permiso/ : status === 409 ? /Actualiza antes/ : /No se pudo confirmar/);
  f.cleanup();
});

test('revalidar rol no desmonta ni borra formulario; handler anterior queda bloqueado', () => {
  const f = uiFixture('src/screens/EspacioScreen.tsx');
  button(nodes(f.render()).find(x => x.type === 'FlatList').props.ListHeaderComponent, 'Invitar miembros por correo').props.onPress();
  nodes(f.render()).find(x => x.props?.accessibilityLabel === 'Correo del invitado').props.onChangeText('fixture@example.invalid');
  const old = button(f.render(), 'Enviar invitación').props.onPress;
  f.roleFetching(); const tree = f.render();
  assert.equal(nodes(tree).find(x => x.props?.accessibilityLabel === 'Correo del invitado').props.value, 'fixture@example.invalid');
  assert.equal(button(tree, 'Enviar invitación').props.disabled, true);
  old(); assert.equal(f.requests.length, 0); f.cleanup();
});
