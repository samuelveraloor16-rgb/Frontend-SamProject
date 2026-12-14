const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const ts = require('typescript');
function load(file, deps = {}, globals = {}, extra = '') {
  const exports = {};
  vm.runInNewContext(ts.transpileModule(fs.readFileSync(file, 'utf8') + extra, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, jsx: ts.JsxEmit.ReactJSX },
  }).outputText, { exports, require: n => { assert.ok(n in deps, n); return deps[n]; },
    Intl, Date, URLSearchParams, AbortController, ...globals });
  return exports;
}
class ApiRequestError extends Error { constructor(statusCode) { super('API'); this.statusCode = statusCode; } }
const zona = 'America/New_York';
const item = { id: 't', titulo: 'Preparar entrega', prioridad: 'URGENTE', estado: 'EN_CURSO', fechaLimite: null,
  vencida: false, tareaPadreId: 'padre', proyecto: { id: 'p', nombre: 'Proyecto visible' }, espacio: { id: 'e', nombre: 'Equipo visible' } };
const page = (grupo = 'HOY', n = 1, items = [item]) => ({ zona, corte: '2026-11-01T06:30:00.000Z',
  inicioHoy: '2026-11-01T04:00:00.000Z', inicioManana: '2026-11-02T05:00:00.000Z', grupo, items,
  meta: { page: n, pageSize: 20, total: 71, totalPaginas: 4, sinFechaEnProximas: true } });
const deferred = () => { let resolve, reject; const promise = new Promise((a, b) => { resolve = a; reject = b; }); return { promise, resolve, reject }; };
function setup(api = {}, vigente = () => true, z = zona) {
  const { MiDiaController } = load('src/lib/MiDiaController.ts', {
    '../api/miDia': { listarMiDia: async (_, g, p) => page(g, p), ...api },
    '../api/client': { ApiRequestError },
    '../api/tareas': { obtenerTarea: async id => ({ id, proyectoId: 'p' }), ...api.tareas },
    '../api/proyectos': { obtenerProyecto: async id => ({ id, archivado: false }), ...api.proyectos },
  });
  return new MiDiaController(z, vigente);
}
test('serializer: ruta exacta, zona codificada, sin actor/scopes/body y señal cancelable', async () => {
  const calls = [], signal = new AbortController().signal;
  const api = load('src/api/miDia.ts', { './client': { request: async (...args) => { calls.push(args); return page(); } } });
  await api.listarMiDia(zona, 'HOY', 2, 100, signal);
  assert.equal(calls[0][0], '/experimental/mi-dia?zona=America%2FNew_York&grupo=HOY&page=2&pageSize=100');
  assert.deepEqual(Object.keys(calls[0][1]), ['signal']); assert.equal(calls[0][1].signal, signal);
  for (const args of [[zona, 'HOY', 0], [zona, 'HOY', 1, 101], [zona, 'HOY', 1, 0], [zona, 'OTRO'], ['', 'HOY'], [zona, 'HOY', 2147483648]]) assert.throws(() => api.listarMiDia(...args));
  assert.equal(calls.length, 1);
});
test('cliente HTTP real con fetch simulado: JWT vigente, GET, 404 y 401 sin fallback', async () => {
  const calls = []; let status = 200, unauthorized = 0;
  const http = load('src/api/client.ts', {
    './config': { API_BASE_URL: 'https://example.invalid/api/v1' },
    './tokenStorage': { getToken: () => 'synthetic-fixture', getTokenVersion: () => 3 },
  }, { fetch: async (url, options) => { calls.push({ url, options }); return {
    status, ok: status === 200, headers: new Headers(), text: async () => JSON.stringify(status === 200 ? page() : { message: 'No disponible' }),
  }; } });
  http.setUnauthorizedHandler(() => unauthorized++);
  const api = load('src/api/miDia.ts', { './client': http });
  assert.equal((await api.listarMiDia(zona, 'HOY')).meta.total, 71);
  assert.equal(calls[0].options.method, 'GET'); assert.equal(calls[0].options.body, undefined);
  assert.equal(calls[0].options.headers.Authorization, 'Bearer synthetic-fixture');
  for (const code of [404, 401]) { status = code; await assert.rejects(api.listarMiDia(zona, 'HOY'), e => e.statusCode === code); }
  assert.equal(unauthorized, 1); assert.equal(calls.length, 3);
});
test('zona real Intl, sin fallback: inválida/abreviatura/offset/Intl ausente son indisponibles', () => {
  const real = load('src/lib/miDia.ts'); assert.equal(typeof real.resolverZonaMiDia(), 'string');
  for (const value of [undefined, '', 'EST', '+05:00', 'No/Existe']) {
    const IntlFake = { DateTimeFormat: function(_, options) { if (options) throw Error('Invalid'); return { resolvedOptions: () => ({ timeZone: value }) }; } };
    assert.equal(load('src/lib/miDia.ts', {}, { Intl: IntlFake }).resolverZonaMiDia(), null);
  }
  assert.equal(load('src/lib/miDia.ts', {}, { Intl: undefined }).resolverZonaMiDia(), null);
});
test('fechas aplican IANA sin desplazar instantes ni 24h; null siempre Sin fecha', () => {
  const lib = load('src/lib/miDia.ts');
  assert.equal(lib.fechaMiDia(null, zona), 'Sin fecha');
  for (const z of [zona, 'Pacific/Kiritimati', 'Australia/Lord_Howe', 'UTC']) {
    const iso = '2026-11-01T06:30:00.000Z';
    assert.equal(lib.fechaMiDia(iso, z), new Intl.DateTimeFormat('es', { timeZone: z, year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }).format(new Date(iso)));
  }
});
test('grupos y páginas bajo demanda: reemplazo, total backend literal, sin precarga ni suma', async () => {
  const calls = []; const c = setup({ listarMiDia: async (z, g, n, size) => { calls.push([z, g, n, size]); return page(g, n); } });
  await c.cargar(); assert.equal(calls.length, 1); assert.equal(c.getSnapshot().datos.meta.total, 71);
  await c.paginar(1); assert.equal(c.getSnapshot().datos.items.length, 1); assert.equal(c.getSnapshot().datos.meta.page, 2);
  await c.paginar(-1); await c.seleccionar('VENCIDAS'); await c.seleccionar('PROXIMAS');
  assert.equal(calls.length, 5); assert.equal(calls.at(-1)[2], 1); assert.equal(calls.at(-1)[3], 20);
  assert.equal(c.getSnapshot().datos.items[0].fechaLimite, null);
});
test('loading limpia página anterior; paginado no concurrente ni fuera del rango servidor', async () => {
  const d = deferred(); let count = 0;
  const c = setup({ listarMiDia: async (_, g, n) => { count++; return count === 1 ? page(g, n) : d.promise; } });
  await c.cargar(); await c.paginar(-1); assert.equal(count, 1);
  const p = c.paginar(1); assert.equal(c.getSnapshot().cargando, true); assert.equal(c.getSnapshot().datos, null);
  await c.paginar(1); assert.equal(count, 2); d.resolve(page('HOY', 2)); await p;
});
test('grupos cambian durante carga: aborta y descarta respuesta antigua fuera de orden', async () => {
  const old = deferred(), newer = deferred(); const signals = [];
  const c = setup({ listarMiDia: (_, g, n, size, signal) => { signals.push(signal); return g === 'HOY' ? old.promise : newer.promise; } });
  const a = c.cargar(), b = c.seleccionar('PROXIMAS'); assert.equal(signals[0].aborted, true);
  newer.resolve(page('PROXIMAS')); await b; old.resolve(page()); await a;
  assert.equal(c.getSnapshot().grupo, 'PROXIMAS'); assert.equal(c.getSnapshot().datos.grupo, 'PROXIMAS');
});
for (const status of [400, 401, 403, 404, 429, 500, 0]) test(`error ${status} purga páginas y conteos; no vacío falso ni retry automático`, async () => {
  let fail = false, calls = 0;
  const c = setup({ listarMiDia: async (_, g, n) => { calls++; if (fail) throw new ApiRequestError(status); return page(g, n); } });
  await c.cargar(); fail = true; await c.paginar(1);
  assert.equal(c.getSnapshot().datos, null); assert.ok(c.getSnapshot().error); assert.equal(calls, 2);
  if (status === 404) {
    assert.match(c.getSnapshot().error, /aún no está disponible/);
    await c.seleccionar('PROXIMAS'); assert.equal(calls, 2);
  }
  fail = false; await c.cargar(); assert.equal(c.getSnapshot().datos.meta.page, 1);
});
test('logout/revocación/blur y nueva zona descartan resultados y no comparten filas', async () => {
  for (const rechazar of [true, false]) {
    const d = deferred(); let actual = true;
    const c = setup({ listarMiDia: () => d.promise }, () => actual);
    const p = c.cargar(); actual = false; c.limpiar();
    if (rechazar) d.reject(new ApiRequestError(401)); else d.resolve(page());
    await p; assert.equal(c.getSnapshot().datos, null); assert.equal(c.getSnapshot().error, null);
    await c.cargar(); assert.equal(c.getSnapshot().datos, null);
  }
  const d = deferred(), c = setup({ listarMiDia: () => d.promise }); const p = c.cargar(); c.limpiar();
  const fresh = setup({}, () => true, 'Europe/Madrid'); assert.equal(fresh.getSnapshot().datos, null);
  d.resolve(page()); await p; assert.equal(c.getSnapshot().datos, null);
});
test('contexto inesperado zona/grupo/página no se presenta', async () => {
  for (const override of [{ zona: 'UTC' }, { grupo: 'VENCIDAS' }, { meta: { ...page().meta, page: 2 } }]) {
    const c = setup({ listarMiDia: async () => ({ ...page(), ...override }) }); await c.cargar();
    assert.equal(c.getSnapshot().datos, null); assert.ok(c.getSnapshot().error);
  }
});
test('abrir detalle por ID con endpoints existentes frescos y doble toque protegido', async () => {
  const d = deferred(); let calls = 0; const opened = [];
  const c = setup({ tareas: { obtenerTarea: async id => { calls++; await d.promise; return { id, proyectoId: 'p' }; } } });
  await c.cargar(); const p = c.abrir('t', (...args) => opened.push(args)); await c.abrir('t', () => {});
  assert.equal(calls, 1); d.resolve(); await p; assert.equal(opened[0][0], 't'); assert.equal(opened[0][1].id, 'p');
});
test('detalle denegado purga; apertura tardía tras cambio de grupo/logout no navega', async () => {
  for (const status of [401, 403, 404]) {
    const c = setup({ tareas: { obtenerTarea: async () => { throw new ApiRequestError(status); } } });
    await c.cargar(); await c.abrir('t', () => assert.fail()); assert.equal(c.getSnapshot().datos, null);
  }
  const d = deferred(), c = setup({ tareas: { obtenerTarea: () => d.promise } });
  await c.cargar(); const p = c.abrir('t', () => assert.fail()); c.limpiar(); d.resolve({ id: 't', proyectoId: 'p' }); await p;
  assert.equal(c.getSnapshot().datos, null);
});

// Árbol JSX y hooks simulados, no renderer nativo ni prueba física.
function ui(snapshot = {}, zoneResolved = zona) {
  const effects = [], focus = [], states = [], actions = [], listeners = [], clears = [], opened = [], cache = [];
  const capturas = [];
  const refs = [];
  const jsx = (type, props, key) => ({ type, props: props || {}, key });
  let stateQueue = [], refQueue = [];
  const state = { grupo: 'PROXIMAS', datos: page('PROXIMAS'), cargando: false, error: null, noDisponible: false, abriendo: null, ...snapshot };
  const c = { getSnapshot: () => state, subscribe() {}, cargar: () => actions.push('load'), limpiar: () => clears.push('clear'),
    seleccionar: g => actions.push(g), paginar: d => actions.push(d), abrir: (id, fn) => fn(id, { id: 'p', archivado: false }) };
  const lib = load('src/lib/miDia.ts');
  const module = load('src/screens/MiDiaScreen.tsx', {
    react: { useCallback: f => f, useEffect: f => effects.push(f), useRef: value => {
      const r = refQueue.length ? refQueue.shift() : { current: value }; refs.push(r); return r;
    }, useState: initial => [stateQueue.length ? stateQueue.shift() : (typeof initial === 'function' ? initial() : initial), v => states.push(v)],
    useSyncExternalStore: (_, get) => get() }, 'react/jsx-runtime': { jsx, jsxs: jsx },
    'react-native': { ...Object.fromEntries(['ActivityIndicator', 'Pressable', 'ScrollView', 'Text', 'View'].map(n => [n,n])),
      AppState: { currentState: 'active', addEventListener: (_, fn) => { listeners.push(fn); return { remove: () => actions.push('unsubscribe') }; } } },
    '@react-navigation/native': { useFocusEffect: f => focus.push(f) },
    'react-native-safe-area-context': { SafeAreaView: 'SafeAreaView' },
    '@tanstack/react-query': { useQueryClient: () => ({ removeQueries: q => cache.push(q), setQueryData: (...q) => cache.push(q) }) },
    '../auth/AuthContext': { useAuth: () => ({ capturarSesion: () => ({ usuarioId: 'u', generation: 2, tokenVersion: 3 }), esSesionActual: () => true }) },
    '../lib/MiDiaController': { MiDiaController: function() { return c; } },
    '../lib/miDia': { ...lib, resolverZonaMiDia: () => zoneResolved }, '../theme/colors': { colors: {} },
  }, {}, '\nexport { MiDiaContenido, MiDiaZona };');
  const nodes = [];
  const walk = n => { if (n == null || typeof n === 'boolean') return; if (Array.isArray(n)) return n.forEach(walk);
    if (typeof n.type === 'function') return walk(n.type(n.props)); nodes.push(n); if (typeof n === 'object') walk(n.props.children); };
  return { module, walk, nodes, effects, focus, states, refs, actions, clears, listeners, c, cache, opened, capturas,
    setZone: value => { zoneResolved = value; },
    content: () => { walk(module.MiDiaContenido({ zona, vigente: () => true, abrir: id => opened.push(id), crearCaptura: () => capturas.push('nueva'), registrar: () => {} })); },
    host: value => { stateQueue = [value]; return module.MiDiaZona({ vigente: () => true, abrir: () => {}, crearCaptura: () => capturas.push('nueva') }); },
    text: () => nodes.filter(n => typeof n === 'string' || typeof n === 'number').join(' '),
    press: label => nodes.find(n => n.type === 'Pressable' && n.props.accessibilityLabel === label).props.onPress() };
}
test('UI: campos completos, conteo backend, Sin fecha, subtarea, páginas y abrir detalle', () => {
  const r = ui(); r.content();
  for (const text of ['Preparar entrega', 'Urgente', 'En curso', 'Sin fecha', 'Proyecto visible', 'Equipo visible', 'Subtarea', 'Incluye sin fecha', '71', zona, 'Captura rápida de tarea']) assert.ok(r.text().includes(text), text);
  r.press('Captura rápida de tarea');
  r.press('Página siguiente'); r.press('Vencidas'); r.press('Abrir tarea: Preparar entrega');
  assert.deepEqual(r.capturas, ['nueva']); assert.deepEqual(r.actions, [1, 'VENCIDAS']); assert.deepEqual(r.opened, ['t']);
});
test('UI: loading y error/404 no presentan vacío ni filas/conteos anteriores', () => {
  for (const s of [{ cargando: true }, { error: 'Mi día aún no está disponible en este servidor.', noDisponible: true }]) {
    const r = ui({ ...s, datos: null }); r.content();
    assert.doesNotMatch(r.text(), /No tienes tareas|Preparar entrega|71/);
    assert.match(r.text(), s.error ? /aún no está disponible/ : /Cargando/);
  }
  const r = ui({ datos: { ...page(), items: [], meta: { ...page().meta, total: 0, totalPaginas: 0 } } }); r.content(); assert.match(r.text(), /No tienes tareas/);
});
test('host: foco/foreground resuelven zona otra vez, limpian controller y avanzan identidad', () => {
  const r = ui(); r.host(null); r.effects.forEach(f => f()); const cleanup = r.focus[0]();
  assert.equal(r.states[0].zona, zona); assert.equal(r.states[0].epoch, 1);
  r.refs[1].current = r.c; r.listeners[0]('background'); assert.equal(r.states.at(-1), null); assert.equal(r.clears.length, 1);
  r.setZone('Europe/Madrid');
  r.listeners[0]('active'); assert.equal(r.states.at(-1).epoch, 2); assert.equal(r.states.at(-1).zona, 'Europe/Madrid'); assert.equal(r.clears.length, 2);
  cleanup(); assert.equal(r.states.at(-1), null); assert.ok(r.actions.includes('unsubscribe'));
});
test('host: zona ausente ofrece comprobación explícita, no consulta ni usa UTC silencioso', () => {
  const r = ui({}, null); const tree = r.host({ zona: null, epoch: 1 }); r.walk(tree);
  assert.match(r.text(), /Zona horaria no disponible/); assert.deepEqual(r.actions, []);
  r.press('Comprobar zona'); assert.equal(r.states.at(-1).zona, null);
});
test('navegación: pestaña adicional preserva Inicio/Bandeja; detalle reutiliza ID y purga caché', () => {
  const src = fs.readFileSync('src/navigation/AppNavigator.tsx', 'utf8');
  for (const name of ['Inicio', 'Bandeja', 'MiDia']) assert.ok(src.includes(`<Tabs.Screen name="${name}"`));
  const r = ui(); const root = r.module.MiDiaScreen({ navigation: { getParent: () => ({ navigate: (...args) => r.opened.push(args) }) } });
  assert.equal(root.key, 'u:2:3'); root.props.abrir('t', { id: 'p' });
  assert.equal(r.opened[0][0], 'TareaDetalle'); assert.equal(r.opened[0][1].tareaId, 't'); assert.equal(r.cache[0].exact, true);
  root.props.crearCaptura(); assert.deepEqual(r.opened[1], ['CapturaRapida']);
});
