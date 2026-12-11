/** Sin renderer nativo ni red: JSX/hooks instrumentados + QueryClient/InfiniteQueryObserver reales. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const ts = require('typescript');
const { QueryClient, InfiniteQueryObserver } = require('@tanstack/react-query');

const plain = value => JSON.parse(JSON.stringify(value));
function load(file, deps = {}, globals = {}) {
  const exports = {};
  vm.runInNewContext(ts.transpileModule(fs.readFileSync(`src/${file}`, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, jsx: ts.JsxEmit.ReactJSX },
  }).outputText, { exports, require: name => {
    assert.ok(name in deps, `Import no permitido: ${name}`);
    return deps[name];
  }, URLSearchParams, ...globals });
  return exports;
}
const logic = load('lib/espacios.ts');
const espacio = (id = 'personal', rol = 'ADMINISTRADOR') => ({
  id, nombre: 'Laboratorio propio', esPersonal: id === 'personal', miRol: rol,
  totalMiembros: 1, asistenteActivo: true, creadoEn: '2026-01-01T00:00:00.000Z',
});
const page = (datos, pagina = 1, totalPaginas = 2) => ({ datos, meta: { pagina, tamanoPagina: 20, total: 25, totalPaginas } });
const deferred = () => { let resolve, reject; const promise = new Promise((a, b) => { resolve = a; reject = b; }); return { promise, resolve, reject }; };
const flush = async () => { for (let i = 0; i < 20; i++) await Promise.resolve(); };

test('nombre trim 1..120: admite un carácter, rechaza vacío/blancos y exceso', () => {
  for (const value of ['A', ' A ', 'a'.repeat(120), ` ${'a'.repeat(120)} `]) assert.equal(logic.validarNombreEspacio(value), null);
  for (const value of ['', '   ', '\t\n', 'a'.repeat(121)]) assert.ok(logic.validarNombreEspacio(value));
});

test('permiso acreditado ADMIN incluyendo personal; MIEMBRO/desconocido/denegado no', () => {
  assert.equal(logic.puedeRenombrarEspacio(espacio(), true, false), true);
  assert.equal(logic.puedeRenombrarEspacio(espacio('equipo'), true, false), true);
  for (const [e, confirmado, denegado] of [[espacio('e', 'MIEMBRO'), true, false], [null, true, false], [espacio(), false, false], [espacio(), true, true]]) {
    assert.equal(logic.puedeRenombrarEspacio(e, confirmado, denegado), false);
  }
});

test('cliente conserva envelope paginado y PATCH solo nombre, independiente del perfil', async () => {
  const calls = [];
  const api = load('api/espacios.ts', { './client': { request: async (path, options) => {
    calls.push({ path, options }); return options ? espacio() : page([espacio()], 2);
  } } });
  const result = await api.listarEspacios({ page: 2, pageSize: 20 });
  assert.equal(result.meta.pagina, 2);
  await api.renombrarEspacio('personal', 'Nombre personalizado');
  await api.crearEspacio('A');
  assert.deepEqual(plain(calls), [
    { path: '/espacios?page=2&pageSize=20' },
    { path: '/espacios/personal', options: { method: 'PATCH', body: { nombre: 'Nombre personalizado' } } },
    { path: '/espacios', options: { method: 'POST', body: { nombre: 'A' } } },
  ]);
});

test('cliente HTTP original conserva 401/sesión y propaga 403/404, solo con fetch doble', async () => {
  let status = 401, unauthorized = 0;
  const client = load('api/client.ts', {
    './config': { API_BASE_URL: 'https://example.invalid/api/v1' },
    './tokenStorage': { getToken: () => 'token-sintetico', getTokenVersion: () => 1 },
  }, { fetch: async () => ({ status, ok: false, headers: { get: () => null },
    text: async () => JSON.stringify({ message: 'Denegado', error: 'Error' }) }) });
  client.setUnauthorizedHandler(() => { unauthorized++; });
  const api = load('api/espacios.ts', { './client': client });
  for (status of [401, 403, 404]) {
    await assert.rejects(api.renombrarEspacio('personal', 'A'), error => error.statusCode === status);
  }
  assert.equal(unauthorized, 1);
});

test('caché actualiza detalle individual e invalida todas las variantes sin inventar totales ni tocar otro contexto', async () => {
  const client = new QueryClient();
  const otro = espacio('otro');
  const first = page([espacio(), otro]);
  client.setQueryData(['espacios', 'lista'], { pages: [first], pageParams: [1] });
  client.setQueryData(['espacios', 'personal'], first);
  client.setQueryData(['espacio', 'otro'], otro);
  client.setQueryData(['perfil'], { nombre: 'Perfil independiente' });
  const renamed = { ...espacio(), nombre: 'Personal personalizado' };
  await logic.actualizarCacheEspacio(client, renamed, () => true);
  assert.equal(client.getQueryData(['espacio', 'personal']).nombre, renamed.nombre);
  assert.deepEqual(client.getQueryData(['espacio', 'otro']), otro);
  assert.deepEqual(client.getQueryData(['perfil']), { nombre: 'Perfil independiente' });
  assert.equal(client.getQueryState(['espacios', 'lista']).isInvalidated, true);
  assert.equal(client.getQueryState(['espacios', 'personal']).isInvalidated, true);
  assert.equal(client.getQueryData(['espacios', 'lista']).pages[0].meta.total, 25);
  client.clear();
});

test('caché descarta respuesta de sesión anterior también durante cancelación asíncrona', async () => {
  let vigente = true;
  const wait = deferred();
  const calls = [];
  const client = { cancelQueries: () => wait.promise, setQueryData: () => calls.push('set'), invalidateQueries: () => calls.push('invalidate') };
  const job = logic.actualizarCacheEspacio(client, espacio(), () => vigente);
  vigente = false;
  wait.resolve();
  await job;
  assert.deepEqual(calls, []);
});

test('hook paginado real: avance manual, dedup ID, error parcial/reintento y refetch sin perder personal', async () => {
  let options;
  let queryResult = {};
  const calls = [];
  let failPage2 = false;
  let renamed = false;
  const api = { listarEspacios: async ({ page: num, pageSize }) => {
    calls.push([num, pageSize]);
    if (num === 2 && failPage2) throw new Error('sin conexión');
    return num === 1 ? page([{ ...espacio(), nombre: renamed ? 'Actualizado' : 'Laboratorio propio' }, espacio('equipo')])
      : page([espacio('equipo'), espacio('ultimo')], 2);
  } };
  const hook = load('hooks/useEspacios.ts', {
    '@tanstack/react-query': { useInfiniteQuery: value => { options = value; return queryResult; } },
    '../api/espacios': api, '../lib/espacios': logic,
  });
  hook.useEspacios();
  const client = new QueryClient({ defaultOptions: { queries: { gcTime: Infinity } } });
  const observer = new InfiniteQueryObserver(client, options);
  await observer.refetch();
  assert.deepEqual(calls, [[1, 20]]); // Ninguna descarga automática del resto.
  failPage2 = true;
  await observer.fetchNextPage();
  assert.equal(observer.getCurrentResult().isFetchNextPageError, true);
  assert.equal(observer.getCurrentResult().data.pages.length, 1);
  failPage2 = false;
  await observer.fetchNextPage();
  queryResult = observer.getCurrentResult();
  assert.deepEqual(plain(hook.useEspacios().espacios.map(e => e.id)), ['personal', 'equipo', 'ultimo']);
  assert.equal(queryResult.hasNextPage, false);
  renamed = true;
  await observer.refetch();
  queryResult = observer.getCurrentResult();
  assert.equal(hook.useEspacios().espacios[0].nombre, 'Actualizado');
  assert.deepEqual(calls, [[1, 20], [2, 20], [2, 20], [1, 20], [2, 20]]);
  client.clear();
});

// Instrumentación mínima: ejecuta las funciones/handlers originales, no simula RN.
function hooks() {
  const values = []; let cursor = 0; const cleanups = [];
  return {
    begin: () => { cursor = 0; }, unmount: () => cleanups.forEach(fn => fn?.()),
    react: {
      useState(initial) { const index = cursor++; if (!(index in values)) values[index] = typeof initial === 'function' ? initial() : initial;
        return [values[index], next => { values[index] = typeof next === 'function' ? next(values[index]) : next; }]; },
      useRef(initial) { const index = cursor++; return values[index] ?? (values[index] = { current: initial }); },
      useLayoutEffect(effect, deps) {
        const index = cursor++;
        if (!(index in values) || deps.some((dep, i) => dep !== values[index][i])) {
          values[index] = deps; cleanups.push(effect());
        }
      },
    },
  };
}
const jsx = { jsx: (type, props) => ({ type, props }), jsxs: (type, props) => ({ type, props }), Fragment: 'Fragment' };
const native = Object.fromEntries(['View', 'Text', 'TextInput', 'Pressable', 'ActivityIndicator', 'FlatList', 'RefreshControl', 'Modal', 'KeyboardAvoidingView', 'Image', 'ScrollView'].map(name => [name, name]));
function nodes(node) {
  if (!node || typeof node !== 'object') return [];
  if (Array.isArray(node)) return node.flatMap(nodes);
  return [node, ...nodes(node.props?.children), ...nodes(node.props?.ListHeaderComponent)];
}
const button = (tree, label) => nodes(tree).find(n => n.type === 'Pressable' && n.props.accessibilityLabel === label);
class ApiRequestError extends Error { constructor(statusCode) { super(`HTTP ${statusCode}`); this.statusCode = statusCode; } }
function formHarness(props = {}, request = async () => espacio()) {
  const state = hooks(); let current = true, session = true;
  const calls = [], cached = [], denied = [], closed = [];
  const auth = { usuario: { id: 'u1' }, capturarSesion: () => ({}), esSesionActual: () => session };
  const Component = load('components/NombreEspacioForm.tsx', {
    react: state.react, 'react/jsx-runtime': jsx, 'react-native': native,
    '@tanstack/react-query': { useQueryClient: () => ({}) },
    '../api/espacios': {
      crearEspacio: nombre => { calls.push({ nombre }); return request(); },
      renombrarEspacio: (id, nombre) => { calls.push({ id, nombre }); return request(); },
    },
    '../api/client': { ApiRequestError, mensajeDeError: e => e.message },
    '../auth/AuthContext': { useAuth: () => auth },
    '../lib/espacios': { ...logic, actualizarCacheEspacio: async (_c, e, vigente) => { if (vigente()) cached.push(e); } },
    '../lib/useGuardaContexto': { useGuardaContexto: () => ({ capturar: () => () => current }) },
  }).NombreEspacioForm;
  const render = () => { state.begin(); return Component({ onCerrar: () => closed.push(true), onDenegado: () => denied.push(true), ...props }); };
  const change = value => { nodes(render()).find(n => n.type === 'TextInput').props.onChangeText(value); };
  return { render, change, calls, cached, denied, closed,
    unmount: () => { current = false; state.unmount(); }, expire: () => { session = false; current = false; } };
}

test('formulario crea un carácter trimmed; doble toque bloqueado sin esperar render', async () => {
  const wait = deferred(); const h = formHarness({}, () => wait.promise);
  h.change(' A ');
  const save = button(h.render(), 'Crear espacio');
  assert.equal(save.props.disabled, false);
  save.props.onPress(); save.props.onPress();
  assert.deepEqual(h.calls, [{ nombre: 'A' }]);
  wait.resolve(espacio('nuevo')); await flush();
  assert.equal(h.closed.length, 1);
  assert.equal(h.cached[0].id, 'nuevo');
});

test('formulario bloquea blancos/exceso, permite máximo trimmed sin cortar entrada', () => {
  const h = formHarness();
  for (const value of [' ', 'a'.repeat(121)]) { h.change(value); const save = button(h.render(), 'Crear espacio'); assert.equal(save.props.disabled, true); save.props.onPress(); }
  assert.equal(h.calls.length, 0);
  h.change(` ${'a'.repeat(120)} `);
  assert.equal(button(h.render(), 'Crear espacio').props.disabled, false);
});

test('renombra personal ADMIN sin acción sobre perfil; desconocido/MIEMBRO bloqueados', async () => {
  const h = formHarness({ espacioId: 'personal', nombreInicial: 'Personal personalizado' });
  button(h.render(), 'Guardar nombre').props.onPress(); await flush();
  assert.deepEqual(h.calls, [{ id: 'personal', nombre: 'Personal personalizado' }]);
  for (const rol of ['MIEMBRO', undefined]) {
    const blocked = formHarness({ espacioId: 'personal', nombreInicial: 'A', permitido: logic.puedeRenombrarEspacio(espacio('personal', rol), false, false) });
    const save = button(blocked.render(), 'Guardar nombre'); assert.equal(save.props.disabled, true); save.props.onPress();
    assert.equal(blocked.calls.length, 0);
  }
});

test('cancelar sin envío conserva datos; cancelar pendiente/reabrir no borra nuevo borrador', async () => {
  const untouched = formHarness({ nombreInicial: 'Borrador' });
  nodes(untouched.render()).find(n => n.type === 'Pressable' && !n.props.accessibilityLabel).props.onPress();
  assert.equal(untouched.calls.length, 0);
  const wait = deferred(); const old = formHarness({}, () => wait.promise);
  old.change('Anterior'); button(old.render(), 'Crear espacio').props.onPress(); old.unmount();
  const fresh = formHarness({ nombreInicial: 'Nuevo borrador' });
  wait.resolve(espacio('nuevo')); await flush();
  assert.equal(old.closed.length, 0);
  assert.equal(old.cached.length, 1); // Escritura ya aplicada, solo caché de su sesión.
  assert.equal(nodes(fresh.render()).find(n => n.type === 'TextInput').props.value, 'Nuevo borrador');
});

for (const status of [400, 403, 404, 429, 0]) {
  test(`error ${status}: conserva nombre, muestra error y revoca permiso solo 403/404`, async () => {
    const h = formHarness({ espacioId: 'personal', nombreInicial: 'Mi nombre' }, async () => { throw new ApiRequestError(status); });
    button(h.render(), 'Guardar nombre').props.onPress(); await flush();
    const tree = h.render();
    assert.equal(nodes(tree).find(n => n.type === 'TextInput').props.value, 'Mi nombre');
    assert.equal(nodes(tree).some(n => n.props?.children === `HTTP ${status}`), true);
    assert.equal(h.denied.length, [403, 404].includes(status) ? 1 : 0);
    assert.equal(h.closed.length, 0); assert.equal(h.cached.length, 0);
  });
}

test('sesión expirada descarta éxito tardío: no caché ni cierre de formulario', async () => {
  const wait = deferred(); const h = formHarness({ nombreInicial: 'A' }, () => wait.promise);
  button(h.render(), 'Crear espacio').props.onPress(); h.expire();
  wait.resolve(espacio()); await flush();
  assert.equal(h.cached.length, 0); assert.equal(h.closed.length, 0);
});

test('handler viejo no envía tras perder permiso o salir del contexto', () => {
  const props = { espacioId: 'personal', nombreInicial: 'A', permitido: true };
  const h = formHarness(props);
  const oldSave = button(h.render(), 'Guardar nombre');
  props.permitido = false; h.render(); oldSave.props.onPress();
  assert.equal(h.calls.length, 0);
  const left = formHarness({ nombreInicial: 'A' });
  const oldCreate = button(left.render(), 'Crear espacio');
  left.unmount(); oldCreate.props.onPress();
  assert.equal(left.calls.length, 0);
});

test('Home con personal y equipo existentes ofrece Crear espacio; carga más solo por acción', () => {
  const state = hooks(); let next = 0;
  const query = { espacios: [espacio(), espacio('equipo')], data: { pages: [page([espacio(), espacio('equipo')])] }, hasNextPage: true, fetchNextPage: () => { next++; } };
  const Home = load('screens/HomeScreen.tsx', {
    react: state.react, 'react/jsx-runtime': jsx, 'react-native': native,
    '@expo/vector-icons': { Ionicons: 'Ionicons' }, '@react-navigation/native': { useNavigation: () => ({}) },
    '@tanstack/react-query': { useQuery: () => ({}) },
    '../auth/AuthContext': { useAuth: () => ({ usuario: { id: 'u', nombre: 'Perfil', email: 'ejemplo@example.invalid' } }) },
    '../api/espacios': { obtenerBandejaTotal: () => {} }, '../theme/colors': { colors: {} },
    '../components/TareaFab': { TareaFab: 'TareaFab' },
    '../components/NombreEspacioForm': { NombreEspacioForm: 'NombreEspacioForm' },
    '../hooks/useEspacios': { useEspacios: () => query }, '../../assets/Logo.png': 1,
    '../components/InvitacionesAcceso': { InvitacionesAcceso: 'InvitacionesAcceso' },
    '../components/NotificacionesAcceso': { NotificacionesAcceso: 'NotificacionesAcceso' },
  }).HomeScreen;
  state.begin(); let tree = Home();
  button(tree, 'Crear espacio de equipo').props.onPress();
  state.begin(); tree = Home();
  assert.equal(nodes(tree).some(n => n.type === 'NombreEspacioForm'), true);
  assert.equal(next, 0);
  nodes(tree).find(n => n.type === 'Pressable' && nodes(n).some(c => c.props?.children === 'Cargar más espacios')).props.onPress();
  assert.equal(next, 1);
});

function screenHarness() {
  const state = hooks();
  const navigated = [];
  let directCalls = 0, refreshed = 0;
  const query = { data: espacio(), isSuccess: true, isFetchedAfterMount: true, isFetching: false,
    refetch: async () => { refreshed++; return { isSuccess: !query.isError }; } };
  const Screen = load('screens/EspacioScreen.tsx', {
    react: state.react, 'react/jsx-runtime': jsx, 'react-native': native,
    '@expo/vector-icons': { Ionicons: 'Ionicons' },
    '@react-navigation/native': { useRoute: () => ({ params: { espacioId: 'personal' } }), useNavigation: () => ({ navigate: (...args) => navigated.push(plain(args)) }) },
    '@tanstack/react-query': { useQueryClient: () => ({ invalidateQueries: async () => {} }), useQuery: options => {
      if (options.queryKey[0] === 'espacio') {
        assert.equal(options.refetchOnMount, 'always');
        assert.equal(options.retry, false);
        options.queryFn();
        return query;
      }
      return { data: { datos: [] }, refetch: async () => {} };
    } },
    '../api/espacios': { obtenerEspacio: id => { assert.equal(id, 'personal'); directCalls++; } },
    '../api/proyectos': {}, '../api/client': { mensajeDeError: e => e.message },
    '../theme/colors': { colors: {} },
    '../components/ScreenHeader': { ScreenHeader: 'ScreenHeader' }, '../components/EmptyState': { EmptyState: 'EmptyState' },
    '../components/ProyectosArchivados': { ProyectosArchivados: 'ProyectosArchivados' },
    '../components/SelectorMiembrosProyecto': { SelectorMiembrosProyecto: 'SelectorMiembrosProyecto' },
    '../lib/fechaEntrada': {},
    '../lib/accionesProyecto': {},
    '../api/tokenStorage': { getTokenVersion: () => 1 },
    '../components/ProgresoBar': {}, '../components/PickerModal': {},
    '../components/NombreEspacioForm': { NombreEspacioForm: 'NombreEspacioForm' },
    '../lib/espacios': logic, '../lib/useGuardaContexto': { useGuardaContexto: () => ({ capturar: () => () => true }) },
    '../auth/AuthContext': { useAuth: () => ({ usuario: { id: 'u1' } }) },
    '../hooks/useInvitaciones': {}, '../lib/invitaciones': {},
  }).EspacioScreen;
  const render = () => { state.begin(); return Screen(); };
  return { render, query, navigated, get directCalls() { return directCalls; }, get refreshed() { return refreshed; } };
}

test('EspacioScreen ofrece solo entrada Miembros con total conocido y navega al directorio dedicado', () => {
  const h = screenHarness(); const tree = h.render();
  const entry = button(tree, 'Abrir miembros del espacio'); assert.ok(entry);
  assert.equal(nodes(tree).some(n => n.type === 'MiembrosEspacioSection'), false);
  assert.equal(button(tree, 'Invitar miembros por correo'), undefined);
  assert.ok(nodes(entry).some(n => n.type === 'Text' && Array.isArray(n.props.children) && n.props.children[0] === 1));
  entry.props.onPress(); assert.deepEqual(h.navigated, [['MiembrosEspacio', { espacioId: 'personal' }]]);
});

test('EspacioScreen no ofrece editar con rol cacheado/no acreditado, MIEMBRO, carga o error', () => {
  const h = screenHarness();
  for (const update of [
    { isFetchedAfterMount: false },
    { isFetchedAfterMount: true, isFetching: true },
    { isFetching: false, data: espacio('personal', 'MIEMBRO') },
    { data: espacio(), isError: true, error: new ApiRequestError(404) },
  ]) {
    Object.assign(h.query, update);
    assert.equal(button(h.render(), 'Editar nombre del espacio'), undefined);
  }
  Object.assign(h.query, { isError: false, isFetching: false, isFetchedAfterMount: true });
  assert.ok(button(h.render(), 'Editar nombre del espacio'));
  assert.ok(h.directCalls > 0);
});

test('EspacioScreen mantiene bloqueo tras 403 aunque caché siga ADMIN; solo revalidación manual exitosa recupera', async () => {
  const h = screenHarness();
  button(h.render(), 'Editar nombre del espacio').props.onPress();
  let tree = h.render();
  const form = nodes(tree).find(n => n.type === 'NombreEspacioForm');
  assert.equal(form.props.espacioId, 'personal');
  assert.equal(form.props.nombreInicial, 'Laboratorio propio');
  form.props.onDenegado();
  tree = h.render();
  assert.equal(nodes(tree).find(n => n.type === 'NombreEspacioForm').props.permitido, false);
  form.props.onCerrar();
  assert.equal(button(h.render(), 'Editar nombre del espacio'), undefined);
  h.query.isError = true; h.query.error = new ApiRequestError(403);
  let refresh = nodes(h.render()).find(n => n.type === 'Pressable' && nodes(n).some(c => c.props?.children === 'Actualizar espacio'));
  refresh.props.onPress(); await flush();
  assert.equal(button(h.render(), 'Editar nombre del espacio'), undefined);
  h.query.isError = false;
  refresh = nodes(h.render()).find(n => n.type === 'Pressable' && nodes(n).some(c => c.props?.children === 'Actualizar espacio'));
  refresh.props.onPress(); await flush();
  assert.ok(button(h.render(), 'Editar nombre del espacio'));
  assert.equal(h.refreshed, 2);
});

test('consumidores con ID usan detalle; Bandeja personal no se presenta como lista completa ni selecciona equipos', () => {
  for (const file of ['components/TareasContent.tsx', 'screens/KanbanScreen.tsx', 'screens/EspacioScreen.tsx']) {
    const source = fs.readFileSync(`src/${file}`, 'utf8');
    assert.doesNotMatch(source, /listarEspacios/);
    assert.match(source, /obtenerEspacio\(espacioId/);
  }
  const source = fs.readFileSync('src/screens/BandejaTabScreen.tsx', 'utf8');
  assert.match(source, /page: 1, pageSize: 1/);
  assert.doesNotMatch(source, /espacios\[0\]/);
});
