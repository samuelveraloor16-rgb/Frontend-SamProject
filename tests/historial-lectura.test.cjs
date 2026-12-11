const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const ts = require('typescript');
const { QueryClient, InfiniteQueryObserver, infiniteQueryOptions } = require('@tanstack/react-query');
function load(file, deps = {}, globals = {}) {
  const exports = {};
  vm.runInNewContext(ts.transpileModule(fs.readFileSync(`src/${file}`, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
  }).outputText, { exports, require: n => { assert.ok(n in deps, n); return deps[n]; },
    Error, Date, URLSearchParams, AbortController, ...globals });
  return exports;
}
const evento = (id = 'evento-1', patch = {}) => ({ id, entidad: 'TAREA', entidadId: 'uuid-privado-tarea', accion: 'ESTADO_CAMBIADO',
  actor: { tipo: 'USUARIO', id: 'uuid-privado-usuario' }, creadoEn: '2026-12-11T12:30:00.000Z',
  detalle: { estadoAnterior: 'PENDIENTE', estadoNuevo: 'HECHA' }, ...patch });
const pagina = (datos = [evento()], siguienteCursor = null) => ({ datos, meta: { limite: 20, siguienteCursor } });
function setup(fetch) {
  let version = 1, unauthorized = 0;
  const client = load('api/client.ts', { './config': { API_BASE_URL: 'https://example.invalid/api/v1' },
    './tokenStorage': { getToken: () => 'jwt-privado', getTokenVersion: () => version } }, { fetch });
  client.setUnauthorizedHandler(() => unauthorized++);
  const api = load('api/historial.ts', { './client': client });
  const logic = load('lib/historialLectura.ts', { '@tanstack/react-query': { infiniteQueryOptions }, '../api/historial': api, '../api/client': client });
  return { client, api, logic, rotar: () => version++, unauthorized: () => unauthorized };
}
const respuesta = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
test('cliente HTTP real: GET por recurso, límite20, cursor opaco escapado y JWT solo cabecera', async () => {
  const calls = [], cursor = 'opaque+/=?&';
  const s = setup(async (url, options) => { calls.push({ url, options }); return respuesta(pagina([], cursor)); });
  for (const tipo of ['proyecto', 'tarea']) {
    const got = await s.api.listarHistorial({ tipo, id: 'id /?' }, cursor, new AbortController().signal);
    assert.equal(got.meta.siguienteCursor, cursor);
    const { url, options } = calls.at(-1), parsed = new URL(url);
    assert.equal(parsed.searchParams.get('limite'), '20'); assert.equal(parsed.searchParams.get('cursor'), cursor);
    assert.match(parsed.pathname, tipo === 'proyecto' ? /\/proyectos\// : /\/tareas\//);
    assert.match(url, /id%20%2F%3F\/historial/);
    assert.equal(options.method, 'GET'); assert.equal(options.body, undefined);
    assert.equal(options.headers.Authorization, 'Bearer jwt-privado'); assert.ok(!url.includes('jwt-privado'));
  }
});
test('validación: detalle tipado, fecha UTC, actor nullable y sin aceptar texto libre desconocido', async () => {
  for (const row of [evento(), evento('2', { actor: { tipo: 'USUARIO', id: null }, accion: 'EDITADO', detalle: { changedFields: ['titulo', 'responsableId', 'etiquetas'] } }),
    evento('3', { actor: { tipo: 'SISTEMA', id: null }, accion: 'MOVIDO', detalle: { proyectoOrigenId: 'a', proyectoDestinoId: 'b' } })]) {
    await setup(async () => respuesta(pagina([row]))).api.listarHistorial({ tipo: 'tarea', id: 'a' }, null);
  }
  for (const patch of [{ creadoEn: 'invalida' }, { creadoEn: '2026-12-11T12:30:00' }, { actor: { tipo: 'SISTEMA', id: 'u' } },
    { accion: 'EDITADO', detalle: { changedFields: ['password'] } }, { detalle: { estadoAnterior: 'PENDIENTE', estadoNuevo: 'VENCIDA' } },
    { accion: 'CREADO', detalle: { titulo: 'contenido sensible' } }, { accion: 'DESCONOCIDO', detalle: {} }]) {
    await assert.rejects(setup(async () => respuesta(pagina([evento('x', patch)]))).api.listarHistorial({ tipo: 'tarea', id: 'a' }, null), e => e.statusCode === 502);
  }
});
test('presentación: enums españoles, jamás identidades/IDs/valores de edición/movimiento', () => {
  const s = setup(() => {});
  for (const row of [evento(), evento('2', { accion: 'EDITADO', detalle: { changedFields: ['descripcion', 'responsableId'] } }),
    evento('3', { accion: 'MOVIDO', detalle: { proyectoOrigenId: 'origen-secreto', proyectoDestinoId: 'destino-secreto' } })]) {
    const visible = JSON.stringify(s.logic.presentarRegistro(row));
    assert.doesNotMatch(visible, /uuid|secreto|usuarioId|changedFields|responsableId/);
  }
  assert.equal(s.logic.presentarRegistro(evento()).detalle, 'Pendiente → Hecha');
  assert.equal(s.logic.presentarRegistro(evento('x', { actor: { tipo: 'USUARIO', id: null } })).actor, 'Usuario no disponible');
  assert.equal(s.logic.presentarRegistro(evento('x', { actor: { tipo: 'SISTEMA', id: null } })).actor, 'Sistema');
});
test('integración TanStack+HTTP simulado: segunda página con cursor UTC, invalidación y refresco reinician corte', async () => {
  const calls = [];
  const s = setup(async url => { const cursor = new URL(url).searchParams.get('cursor'); calls.push(cursor);
    return respuesta(cursor ? pagina([evento('segundo')]) : pagina([evento('primero')], 'cursor-corte-UTC')); });
  const recurso = { tipo: 'proyecto', id: 'archivado' }, options = s.logic.historialLecturaOptions(recurso, 'sesion-A', () => true);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const observer = new InfiniteQueryObserver(client, { ...options, enabled: false });
  const off = observer.subscribe(() => {});
  try {
    await observer.refetch(); await observer.fetchNextPage();
    assert.equal(observer.getCurrentResult().data.pages.length, 2); assert.deepEqual(calls, [null, 'cursor-corte-UTC']);
    // La invalidación de una lectura activa reconsulta primero el corte nuevo.
    observer.setOptions({ ...options, staleTime: Infinity });
    calls.length = 0;
    await client.invalidateQueries({ queryKey: options.queryKey, exact: true });
    assert.deepEqual(calls, [null, 'cursor-corte-UTC']);
    calls.length = 0;
    await client.resetQueries({ queryKey: options.queryKey, exact: true });
    assert.deepEqual(calls, [null]); assert.equal(observer.getCurrentResult().data.pages.length, 1);
    assert.notDeepEqual(options.queryKey, s.logic.historialKey({ tipo: 'tarea', id: recurso.id }, 'sesion-A'));
    assert.notDeepEqual(options.queryKey, s.logic.historialKey(recurso, 'sesion-B'));
  } finally { off(); client.clear(); }
});
test('400/401/404/429/503: sin retry ni error técnico visible, 401 conserva manejador común', async () => {
  for (const status of [400, 401, 403, 404, 429, 503]) {
    let calls = 0;
    const s = setup(async () => { calls++; return respuesta({ message: 'HISTORIAL_CURSOR_SECRET / secretos uuid-privado' }, status); });
    const client = new QueryClient();
    try {
      const options = s.logic.historialLecturaOptions({ tipo: 'tarea', id: 'a' }, 's', () => true);
      await assert.rejects(client.fetchInfiniteQuery(options), e => {
        assert.equal(s.logic.historialDenegado(e), [401, 403, 404].includes(status));
        assert.doesNotMatch(s.logic.mensajeHistorial(e), /SECRET|uuid|secretos/); return e.statusCode === status;
      });
      assert.equal(calls, 1); assert.equal(s.unauthorized(), status === 401 ? 1 : 0);
    } finally { client.clear(); }
  }
});
test('cambio sesión y cancelación: respuesta tardía descartada; desmontaje aborta transporte', async () => {
  let resolve, signal;
  const s = setup((url, options) => { signal = options.signal; return new Promise(r => resolve = r); });
  const options = s.logic.historialLecturaOptions({ tipo: 'tarea', id: 'a' }, 's', () => true);
  const client = new QueryClient();
  const promise = client.fetchInfiniteQuery(options); s.rotar(); resolve(respuesta(pagina()));
  await assert.rejects(promise, /sesión/); client.clear();
  const observer = new InfiniteQueryObserver(client, options), off = observer.subscribe(() => {});
  await Promise.resolve(); off(); assert.equal(signal.aborted, true); resolve(respuesta(pagina()));
  client.clear();
});
test('denegación de página retira acceso una vez; respuesta vieja no revoca otra sesión', async () => {
  for (const actual of [true, false]) {
    let resolve, vigente = true, denied = 0;
    const s = setup(() => new Promise(r => resolve = r));
    const options = s.logic.historialLecturaOptions({ tipo: 'tarea', id: 't' }, 's', () => vigente, () => denied++);
    const promise = options.queryFn({ pageParam: 'cursor', signal: new AbortController().signal });
    vigente = actual; resolve(respuesta({ message: 'no disponible' }, 404));
    await assert.rejects(promise); assert.equal(denied, actual ? 1 : 0);
  }
});
test('foco: caché efímera se elimina al desmontar; nueva apertura pide primera página', async () => {
  const calls = [], s = setup(async url => { calls.push(new URL(url).searchParams.get('cursor')); return respuesta(pagina()); });
  const client = new QueryClient(), options = s.logic.historialLecturaOptions({ tipo: 'proyecto', id: 'p' }, 's', () => true);
  try {
    let observer = new InfiniteQueryObserver(client, { ...options, enabled: false });
    let off = observer.subscribe(() => {}); await observer.refetch(); off();
    await new Promise(resolve => setTimeout(resolve, 10));
    assert.equal(client.getQueryData(options.queryKey), undefined);
    observer = new InfiniteQueryObserver(client, { ...options, enabled: false }); off = observer.subscribe(() => {});
    await observer.refetch(); assert.deepEqual(calls, [null, null]); off();
  } finally { client.clear(); }
});
function jsx(type, props) { return { type, props: props ?? {} }; }
function ui(query, focused = true, logic = setup(() => {}).logic) {
  const effects = [], calls = [], states = [];
  const hooks = { useEffect: fn => effects.push(fn), useState: value => [value, v => states.push(v)] };
  const deps = { react: hooks, 'react/jsx-runtime': { jsx, jsxs: jsx },
    'react-native': { View: 'View', Text: 'Text', FlatList: 'FlatList', ActivityIndicator: 'Spinner' },
    '@react-navigation/native': { useIsFocused: () => focused, useRoute: () => ({ params: { tipo: 'tarea', id: 't' } }) },
    '@tanstack/react-query': { useInfiniteQuery: () => query, useQueryClient: () => ({ resetQueries: p => calls.push(['reset', p]), removeQueries: p => calls.push(['remove', p]) }) },
    '../auth/AuthContext': { useAuth: () => ({ capturarSesion: () => ({ usuarioId: 'u', generation: 1, tokenVersion: 1 }), esSesionActual: () => true }) },
    '../lib/historialLectura': logic, '../lib/format': { formatFechaCorta: () => '11 dic 2026, 07:30' },
    '../components/ScreenHeader': { ScreenHeader: 'Header' }, '../components/PrimaryButton': { PrimaryButton: 'Button' }, '../theme/colors': { colors: { primary: '#245B4A' } } };
  const module = load('screens/HistorialScreen.tsx', deps);
  return { module, effects, calls, states };
}
const nodes = t => !t || typeof t !== 'object' ? [] : Array.isArray(t) ? t.flatMap(nodes) : [t, ...nodes(t.props?.children)];
test('UI: lista solo lectura, vacío/error/carga, refresco/cargar más y pérdida acceso sin caché', () => {
  const s = setup(() => {});
  for (const status of [null, 400, 404, 503]) {
    let next = 0;
    const q = { isPending: false, isFetching: false, isFetchingNextPage: false, isError: status !== null,
      error: status ? new s.client.ApiRequestError(status, 'Error', ['privado']) : null,
      data: { pages: [pagina()] }, hasNextPage: true, fetchNextPage: () => next++ };
    const h = ui(q, true, s.logic), tree = h.module.HistorialContenido({ recurso: { tipo: 'proyecto', id: 'p' }, sesion: 's', vigente: () => true });
    assert.equal(tree.props.data.length, status ? 0 : 1);
    const buttons = nodes([tree.props.ListHeaderComponent, tree.props.ListFooterComponent]).filter(n => n.type === 'Button');
    assert.equal(buttons.length, status === 404 ? 0 : status ? 1 : 2);
    if (status !== 404) { buttons[0].props.onPress(); assert.equal(h.calls[0][0], 'reset'); }
    if (!status) {
      buttons[1].props.onPress(); assert.equal(next, 1);
      assert.doesNotMatch(JSON.stringify(tree.props.renderItem({ item: evento() })), /uuid-privado/);
    }
    h.effects.forEach(fn => fn());
    if (status === 404) assert.equal(h.calls[0][0], 'remove');
  }
  const busy = ui({ isFetching: true, isPending: true });
  const tree = busy.module.HistorialContenido({ recurso: { tipo: 'tarea', id: 't' }, sesion: 's', vigente: () => true });
  assert.equal(tree.props.ListEmptyComponent.type, 'Spinner'); tree.props.onRefresh(); assert.equal(busy.calls.length, 0);
  const blurred = ui({}, false); assert.equal(blurred.module.HistorialScreen().props.children[1], null);
});
test('navegación: proyecto y tarea exponen historial también archivados; ruta autenticada', () => {
  for (const [file, tipo] of [['ProyectoScreen.tsx', 'proyecto'], ['TareaDetalleScreen.tsx', 'tarea']]) {
    const text = fs.readFileSync(`src/screens/${file}`, 'utf8');
    assert.match(text, new RegExp(`navigate\\('Historial', \\{ tipo: '${tipo}'`));
  }
  assert.match(fs.readFileSync('src/navigation/AppNavigator.tsx', 'utf8'), /name="Historial" component=\{HistorialScreen\}/);
});
