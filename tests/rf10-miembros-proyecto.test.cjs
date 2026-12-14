const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const ts = require('typescript');
const plain = x => JSON.parse(JSON.stringify(x));
function load(path, deps) {
  const exports = {};
  vm.runInNewContext(ts.transpileModule(fs.readFileSync(`src/${path}`, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, jsx: ts.JsxEmit.ReactJSX } }).outputText, { exports, require: n => { assert.ok(n in deps, n); return deps[n]; }, Date, Object, Map });
  return exports;
}
const jsx = { jsx: (type, props) => ({ type, props }), jsxs: (type, props) => ({ type, props }), Fragment: 'Fragment' };
const hosts = Object.fromEntries(['ActivityIndicator','View','Text','Pressable','TextInput','Modal','KeyboardAvoidingView','ScrollView','FlatList','RefreshControl'].map(s => [s, s]));
function all(x) { return !x || typeof x !== 'object' ? [] : [x, ...Object.values(x).flatMap(all)]; }
function find(tree, label) { return all(tree).find(x => x.props?.accessibilityLabel === label); }
function hooks() {
  const slots = []; let i = 0;
  return { reset: () => { i = 0; }, useLayoutEffect: f => f(), useState(init) { const n = i++; if (!(n in slots)) slots[n] = typeof init === 'function' ? init() : init; return [slots[n], v => { slots[n] = typeof v === 'function' ? v(slots[n]) : v; }]; }, useRef(init) { const n = i++; return slots[n] ??= { current: init }; } };
}
const ana = { id: 'privado-a', nombre: 'Ana', email: 'ana@example.test' };
const bob = { id: 'privado-b', nombre: 'Bruno', email: 'bruno@example.test' };
const proyecto = { id: 'p', espacioId: 'e', nombre: 'Proyecto', descripcion: 'Detalle', fechaInicio: null, fechaFin: null, miembros: [ana], archivado: false };
test('API real conserva miembros opcionales y PATCH reemplaza incluso por []', async () => {
  const calls = [];
  const api = load('api/proyectos.ts', { './client': { request: async (...a) => { calls.push(plain(a)); return proyecto; } }, './espacios': { queryString: () => '' } });
  await api.crearProyecto('e', { nombre: 'Nuevo' });
  await api.crearProyecto('e', { nombre: 'Nuevo', miembros: [ana.id] });
  await api.actualizarProyecto('p', { miembros: [] });
  assert.deepEqual(calls, [['/espacios/e/proyectos', { method: 'POST', body: { nombre: 'Nuevo' } }], ['/espacios/e/proyectos', { method: 'POST', body: { nombre: 'Nuevo', miembros: [ana.id] } }], ['/proyectos/p', { method: 'PATCH', body: { miembros: [] } }]]);
});
function selectorHarness() {
  const react = hooks(), alerts = [], changes = []; let version = 1, valid = true, opts, more = 0;
  const q = { isSuccess: true, isError: false, hasNextPage: true, data: { pages: [{ datos: [{ usuarioId: ana.id, nombre: ana.nombre, email: ana.email }], meta: { pagina: 1, totalPaginas: 2 } }, { datos: [{ usuarioId: bob.id, nombre: bob.nombre, email: bob.email }] }] }, fetchNextPage: () => { more++; }, refetch: () => {} };
  const C = load('components/SelectorMiembrosProyecto.tsx', { react, 'react/jsx-runtime': jsx, 'react-native': { ...hosts, Alert: { alert: (...a) => alerts.push(a) } }, '@tanstack/react-query': { useInfiniteQuery: o => { opts = o; return q; } }, '../api/espacios': { listarMiembrosEspacio: (...a) => a }, '../api/tokenStorage': { getTokenVersion: () => version }, '../api/client': { mensajeDeError: () => 'Acceso no disponible' }, '../lib/useGuardaContexto': { useGuardaContexto: () => ({ capturar: () => () => valid }) } }).SelectorMiembrosProyecto;
  const props = { espacioId: 'e', valor: [ana], disabled: false, confirmarQuitar: true, onChange: x => changes.push(plain(x)) };
  return { render: () => { react.reset(); return C(props); }, props, q, alerts, changes, setVersion: v => { version = v; }, invalidate: () => { valid = false; }, get opts() { return opts; }, get more() { return more; } };
}
test('directorio lector paginado mantiene selección fuera de página y no muestra UUID ni roles', () => {
  const h = selectorHarness(); const tree = h.render();
  assert.equal(h.opts.initialPageParam, 1); assert.equal(h.opts.getNextPageParam({ meta: { pagina: 1, totalPaginas: 2 } }), 2);
  assert.equal(h.opts.getNextPageParam({ meta: { pagina: 2, totalPaginas: 2 } }), undefined);
  assert.deepEqual(plain(h.opts.queryFn({ pageParam: 2, signal: 'signal' })), ['e', 2, 'signal']);
  find(tree, 'Bruno').props.onPress(); assert.deepEqual(h.changes[0], [ana, bob]);
  const texts = all(tree).filter(x => x.type === 'Text').map(x => x.props.children).flat().join(' ');
  assert.ok(!texts.includes(ana.id)); assert.ok(!texts.includes('ADMINISTRADOR'));
  all(tree).find(x => x.type === 'Pressable' && x.props.children?.props?.children === 'Cargar más miembros').props.onPress(); assert.equal(h.more, 1);
});
test('quitar es confirmado SOLO del proyecto; cancelación y callbacks tardíos no cambian selección', () => {
  const h = selectorHarness(); find(h.render(), 'Quitar del proyecto a Ana').props.onPress();
  assert.equal(h.changes.length, 0); assert.match(h.alerts[0][1], /No se quitará del espacio/);
  h.alerts[0][2][1].onPress(); assert.deepEqual(h.changes, [[]]);
  const late = selectorHarness(); find(late.render(), 'Quitar del proyecto a Ana').props.onPress(); late.invalidate(); late.alerts[0][2][1].onPress(); assert.equal(late.changes.length, 0);
  const session = selectorHarness(); const old = find(session.render(), 'Bruno'); session.setVersion(2); old.props.onPress(); assert.equal(session.changes.length, 0);
  const changed = selectorHarness(); find(changed.render(), 'Quitar del proyecto a Ana').props.onPress(); changed.props.valor = [ana, bob]; changed.render(); changed.alerts[0][2][1].onPress(); assert.equal(changed.changes.length, 0);
});
test('error de autoridad oculta todas las personas cacheadas y bloquea selección', () => {
  const h = selectorHarness(); h.q.isError = true; h.q.isSuccess = false; const tree = h.render();
  assert.equal(find(tree, 'Ana'), undefined); assert.equal(find(tree, 'Bruno'), undefined); assert.equal(find(tree, 'Quitar del proyecto a Ana'), undefined);
  assert.ok(!all(tree).some(x => x.type === 'Text' && JSON.stringify(x.props.children).includes(ana.email)));
});
test('TanStack real y API directorio: páginas 20+1, abort signal y aislamiento de sesión', async () => {
  const { QueryClient, InfiniteQueryObserver } = require('@tanstack/react-query');
  const calls = [], h = selectorHarness(); h.render();
  const api = load('api/espacios.ts', { './client': { request: async (path, opts) => {
    calls.push(path); assert.ok(opts.signal);
    const page = Number(path.match(/page=(\d+)/)[1]);
    return { datos: Array.from({ length: page === 1 ? 20 : 1 }, (_, i) => ({ usuarioId: `${page}-${i}`, nombre: `Persona ${page}-${i}` })), meta: { pagina: page, totalPaginas: 2 } };
  } } });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const observer = new InfiniteQueryObserver(client, { ...h.opts, queryFn: ({ pageParam, signal }) => api.listarMiembrosEspacio('e/1', pageParam, signal) });
  const unsub = observer.subscribe(() => {});
  try {
    await observer.refetch(); await observer.fetchNextPage();
    assert.equal(observer.getCurrentResult().data.pages.flatMap(p => p.datos).length, 21);
    assert.ok(calls.includes('/espacios/e%2F1/miembros?page=2&pageSize=20'));
    const oldKey = h.opts.queryKey; h.setVersion(2); h.render();
    assert.notDeepEqual(plain(oldKey), plain(h.opts.queryKey)); assert.equal(client.getQueryData(h.opts.queryKey), undefined);
  } finally { unsub(); client.clear(); }
});
test('ficha presenta nombre descripción fechas y miembros incluso archivada; nunca IDs', () => {
  const C = load('components/FichaProyecto.tsx', { 'react/jsx-runtime': jsx, 'react-native': hosts, '../lib/fechas': { formatFechaHora: () => '12 dic 2026' } }).FichaProyecto;
  const tree = C({ proyecto: { ...proyecto, archivado: true, fechaInicio: '2026-12-12T00:00:00Z' } });
  const texts = all(tree).filter(x => x.type === 'Text').map(x => x.props.children).flat().join(' ');
  for (const value of ['Proyecto','Detalle','12 dic 2026','Sin fecha','Ana']) assert.ok(texts.includes(value));
  assert.ok(!texts.includes(ana.id)); assert.ok(!all(tree).some(x => x.type === 'Pressable'));
});
function gestionHarness(p = proyecto) {
  const react = hooks(), sent = [], keys = []; let options, version = 1;
  const logic = load('lib/edicionProyecto.ts', { './fechaEntrada': { isoAEntrada: x => x.slice(0,10), entradaAIso: x => x } });
  const C = load('components/GestionProyecto.tsx', { react, 'react/jsx-runtime': jsx, 'react-native': { ...hosts, Alert: { alert() {} } }, '@tanstack/react-query': { useQueryClient: () => ({ invalidateQueries: async x => keys.push(plain(x.queryKey)) }), useMutation: o => { options = o; return { isPending: false, mutate: x => sent.push(x) }; } }, '../api/proyectos': {}, '../api/tokenStorage': { getTokenVersion: () => version }, '../api/client': { mensajeDeError: () => 'Error' }, '../lib/edicionProyecto': logic, '../lib/accionesProyecto': { resultadoIncierto: e => e.statusCode >= 500 }, '../lib/useGuardaContexto': { useGuardaContexto: () => ({ capturar: () => () => true }) }, './FormField': { FormField: 'FormField' }, './SelectorMiembrosProyecto': { SelectorMiembrosProyecto: 'Selector' } }).GestionProyecto;
  const render = () => { react.reset(); return C({ proyecto: p }); };
  const save = tree => all(tree).find(x => x.type === 'Pressable' && x.props.children?.props?.children === 'Guardar proyecto');
  return { render, save, sent, keys, setVersion: x => { version = x; }, get options() { return options; } };
}
test('edición envía conjunto completo/[] solo si se tocó, sin nuevo gate admin; refresca cachés', async () => {
  const h = gestionHarness(); find(h.render(), 'Editar proyecto').props.onPress(); let tree = h.render();
  all(tree).find(x => x.type === 'FormField' && x.props.label === 'Nombre del proyecto').props.onChangeText('Nuevo');
  h.save(h.render()).props.onPress(); assert.deepEqual(plain(h.sent[0].cambios), { nombre: 'Nuevo' });
  await h.options.onSuccess(proyecto, h.sent[0]); h.options.onSettled();
  find(h.render(), 'Editar proyecto').props.onPress(); tree = h.render(); all(tree).find(x => x.type === 'Selector').props.onChange([]);
  h.save(h.render()).props.onPress(); assert.deepEqual(plain(h.sent[1].cambios), { miembros: [] });
  await h.options.onSuccess(proyecto, h.sent[1]); assert.ok(h.keys.some(k => k[0] === 'proyecto')); assert.ok(h.keys.some(k => k[0] === 'proyectos'));
});
test('archivado no monta selector y sesión cambiada no puede guardar selección vieja', () => {
  const archived = gestionHarness({ ...proyecto, archivado: true }); assert.ok(!all(archived.render()).some(x => x.type === 'Selector'));
  const h = gestionHarness(); find(h.render(), 'Editar proyecto').props.onPress(); all(h.render()).find(x => x.type === 'Selector').props.onChange([ana,bob]);
  const old = h.save(h.render()); h.setVersion(2); old.props.onPress(); assert.equal(h.sent.length, 0);
});
function crearHarness() {
  const react = hooks(), sent = [], keys = [], created = []; let options, valid = true, version = 1;
  class ApiRequestError extends Error { constructor(statusCode) { super(); this.statusCode = statusCode; } }
  const noop = {};
  const C = load('screens/EspacioScreen.tsx', {
    react, 'react/jsx-runtime': jsx, 'react-native': { ...hosts, Platform: { OS: 'android' } }, '@expo/vector-icons': noop,
    '@react-navigation/native': noop,
    '@tanstack/react-query': { useQueryClient: () => ({ invalidateQueries: x => keys.push(plain(x.queryKey)) }), useMutation: o => { options = o; return { isPending: false, mutate: x => sent.push(x), reset() {} }; } },
    '../api/espacios': noop, '../api/proyectos': { crearProyecto: async (...a) => a }, '../components/ProyectosArchivados': noop,
    '../components/SelectorMiembrosProyecto': { SelectorMiembrosProyecto: 'Selector' },
    '../components/SelectorPlantillaProyecto': { SelectorPlantillaProyecto: 'SelectorPlantilla' },
    '../lib/fechaEntrada': { entradaAIso: s => /^\d{4}-\d\d-\d\d$/.test(s) && Number.isFinite(Date.parse(s)) ? `${s}T00:00:00.000Z` : null },
    '../lib/accionesProyecto': { resultadoIncierto: e => e.statusCode >= 500 }, '../api/tokenStorage': { getTokenVersion: () => version },
    '../api/client': { ApiRequestError, mensajeDeError: () => 'Error' }, '../theme/colors': noop, '../components/ScreenHeader': noop,
    '../components/EmptyState': noop, '../components/ProgresoBar': noop, '../components/NombreEspacioForm': noop,
    '../lib/espacios': noop, '../lib/useGuardaContexto': { useGuardaContexto: () => ({ capturar: () => () => valid }) }, '../auth/AuthContext': noop,
  }).CrearProyectoModal;
  return { render: () => { react.reset(); return C({ visible: true, espacioId: 'e', onCerrar() {}, onCreado: x => created.push(x) }); }, sent, keys, created, ApiRequestError, invalidate: () => { valid = false; }, setVersion: x => { version = x; }, get options() { return options; } };
}
test('creación permite fechas y selección opcionales con API existente, doble toque protegido', async () => {
  const h = crearHarness(); find(h.render(), 'Nombre del proyecto').props.onChangeText('Nuevo');
  let tree = h.render(); find(tree, 'Inicio del proyecto (AAAA-MM-DD, opcional)').props.onChangeText('2026-12-01');
  find(tree, 'Fin del proyecto (AAAA-MM-DD, opcional)').props.onChangeText('2026-12-20');
  all(tree).find(x => x.type === 'Selector').props.onChange([bob]);
  tree = h.render(); assert.equal(find(tree, 'Crear proyecto').props.disabled, false);
  find(tree, 'Crear proyecto').props.onPress(); find(tree, 'Crear proyecto').props.onPress(); assert.equal(h.sent.length, 1);
  const result = await h.options.mutationFn(h.sent[0]);
  assert.deepEqual(plain(result), ['e', { nombre: 'Nuevo', fechaInicio: '2026-12-01T00:00:00.000Z', fechaFin: '2026-12-20T00:00:00.000Z', miembros: [bob.id] }]);
  h.options.onSuccess(proyecto, h.sent[0]); assert.deepEqual(h.created, ['p']); assert.ok(h.keys.some(k => k[0] === 'proyectos'));
});
test('plantillas: conserva versión exacta y 409 exige elección explícita sin reenvío', async () => {
  const h = crearHarness(), version = 'a'.repeat(64);
  find(h.render(), 'Nombre del proyecto').props.onChangeText('Nuevo');
  all(h.render()).find(x => x.type === 'SelectorPlantilla').props.onChange({ id: 'tesis', version });
  let tree = h.render(); find(tree, 'Crear proyecto').props.onPress();
  assert.deepEqual(plain(await h.options.mutationFn(h.sent[0])), ['e', { nombre: 'Nuevo', plantillaId: 'tesis', plantillaVersion: version }]);
  h.options.onError(new h.ApiRequestError(409), h.sent[0]); h.options.onSettled();
  tree = h.render(); assert.equal(h.sent.length, 1); assert.equal(find(tree, 'Crear proyecto').props.disabled, true);
  const selector = all(tree).find(x => x.type === 'SelectorPlantilla'); assert.equal(selector.props.generacion, 1); assert.equal(selector.props.valor, null);
  selector.props.onChange(null); tree = h.render(); assert.equal(find(tree, 'Crear proyecto').props.disabled, false);
});
test('creación sin tocar miembros omite campo, valida fechas y descarta resultado tardío', async () => {
  const h = crearHarness(); find(h.render(), 'Nombre del proyecto').props.onChangeText('Nuevo');
  let tree = h.render(); assert.deepEqual(plain(await h.options.mutationFn({})), ['e', { nombre: 'Nuevo' }]);
  find(tree, 'Inicio del proyecto (AAAA-MM-DD, opcional)').props.onChangeText('incorrecta'); tree = h.render(); assert.equal(find(tree, 'Crear proyecto').props.disabled, true);
  find(tree, 'Inicio del proyecto (AAAA-MM-DD, opcional)').props.onChangeText('2026-12-20'); find(tree, 'Fin del proyecto (AAAA-MM-DD, opcional)').props.onChangeText('2026-12-01');
  tree = h.render(); assert.equal(find(tree, 'Crear proyecto').props.disabled, true);
  find(tree, 'Fin del proyecto (AAAA-MM-DD, opcional)').props.onChangeText(''); tree = h.render();
  find(tree, 'Crear proyecto').props.onPress(); h.invalidate(); h.options.onSuccess(proyecto, h.sent[0]); assert.equal(h.created.length, 0); assert.equal(h.keys.length, 0);
});
test('creación resultado incierto bloquea reenvío y una sesión nueva no revive callback viejo', () => {
  const h = crearHarness(); find(h.render(), 'Nombre del proyecto').props.onChangeText('Nuevo');
  find(h.render(), 'Crear proyecto').props.onPress(); h.options.onError({ statusCode: 503 }, h.sent[0]); h.options.onSettled();
  let tree = h.render(); assert.equal(find(tree, 'Crear proyecto').props.disabled, true); find(tree, 'Crear proyecto').props.onPress(); assert.equal(h.sent.length, 1);
  const other = crearHarness(); find(other.render(), 'Nombre del proyecto').props.onChangeText('Nuevo'); tree = other.render(); other.setVersion(2); find(tree, 'Crear proyecto').props.onPress(); assert.equal(other.sent.length, 0);
});
