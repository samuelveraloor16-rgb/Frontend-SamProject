const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const ts = require('typescript');
const { QueryClient, QueryObserver } = require('@tanstack/react-query');
function load(file, deps = {}) {
  const exports = {};
  vm.runInNewContext(ts.transpileModule(fs.readFileSync(file, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, jsx: ts.JsxEmit.ReactJSX },
  }).outputText, { exports, require: n => { assert.ok(n in deps, n); return deps[n]; } });
  return exports;
}
function render(result = {}) {
  const effects = [], queries = [], invalidations = [], requests = [], navigations = [];
  let actual = true, total = 137;
  const jsx = (type, props, key) => ({ type, props: props || {}, key });
  const api = load('src/api/notificaciones.ts', {
    './client': { request: async (path, options) => { requests.push({ path, options }); return { datos: [{ id: 'una' }], meta: { total } }; } },
    './espacios': { queryString: obj => '?' + new URLSearchParams(obj) },
  });
  const component = load('src/components/NotificacionesAcceso.tsx', {
    react: { useCallback: fn => fn }, 'react/jsx-runtime': { jsx, jsxs: jsx },
    'react-native': { Pressable: 'Pressable', Text: 'Text' },
    '@tanstack/react-query': { useQuery: options => { queries.push(options); return { refetch: () => requests.push('refresh'), ...result }; },
      useQueryClient: () => ({ cancelQueries: options => invalidations.push(options) }) },
    '../auth/AuthContext': { useAuth: () => ({ capturarSesion: () => ({ usuarioId: 'u', generation: 1, tokenVersion: 2 }), esSesionActual: () => actual }) },
    '../api/notificaciones': api,
    '../hooks/useRefrescoNotificaciones': { useRefrescoNotificaciones: (refresh, clear) => effects.push({ refresh, clear }) },
  });
  const root = component.NotificacionesAcceso({ abrir: () => navigations.push('abrir') });
  const nodes = [];
  function walk(n) {
    if (n == null || typeof n === 'boolean') return;
    if (Array.isArray(n)) return n.forEach(walk);
    if (typeof n.type === 'function') return walk(n.type(n.props));
    nodes.push(n); if (typeof n === 'object') walk(n.props.children);
  }
  walk(root);
  return { nodes, text: nodes.filter(n => typeof n === 'string').join(' '), effects, queries, invalidations, requests, navigations,
    cambiarSesion: () => { actual = false; }, total: value => { total = value; } };
}
test('badge muestra únicamente total canónico; sin datos/error no inventa cero ni mantiene conteo viejo', () => {
  assert.match(render({ data: 137 }).text, /Pendientes: 137/);
  assert.match(render({ data: 0 }).text, /Pendientes: 0/);
  for (const result of [{}, { isFetching: true, data: 137 }, { isError: true, data: 137 }]) {
    const ui = render(result); assert.doesNotMatch(ui.text, /Pendientes: (0|137)/);
  }
  const ui = render({ data: 137 }); ui.nodes.find(n => n.type === 'Pressable').props.onPress();
  assert.deepEqual(ui.navigations, ['abrir']); assert.match(ui.nodes.find(n => n.type === 'Pressable').props.accessibilityLabel, /137/);
});
test('lectura acotada al foco, cleanup cancelable y sello impide consultar/publicar para otra sesión', async () => {
  const ui = render(); assert.equal(ui.queries[0].enabled, false); assert.equal(ui.queries[0].retry, false);
  assert.equal(ui.queries[0].gcTime, 0); assert.equal(ui.queries[0].refetchOnWindowFocus, false);
  ui.effects[0].refresh(); assert.deepEqual(ui.requests, ['refresh']);
  ui.effects[0].clear(); assert.equal(ui.invalidations[0].exact, true);
  const signal = new AbortController().signal;
  assert.equal(await ui.queries[0].queryFn({ signal }), 137);
  assert.equal(ui.requests[1].path, '/notificaciones?page=1&pageSize=1&leida=false');
  assert.equal(ui.requests[1].options.signal, signal);
  ui.cambiarSesion(); await assert.rejects(ui.queries[0].queryFn({ signal }));
  ui.effects[0].refresh(); assert.equal(ui.requests.length, 2);
});
test('QueryClient real: invalidación tras marcado y nuevo foco releen total, no descuentan la página', async () => {
  const ui = render(); const options = ui.queries[0];
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
  const observer = new QueryObserver(client, options), unsubscribe = observer.subscribe(() => {});
  try {
    await observer.refetch(); assert.equal(observer.getCurrentResult().data, 137);
    ui.total(92);
    await client.invalidateQueries({ queryKey: ['notificaciones-pendientes'], refetchType: 'none' });
    assert.equal(observer.getCurrentResult().data, 137);
    await observer.refetch(); assert.equal(observer.getCurrentResult().data, 92);
    assert.equal(ui.requests.length, 2);
  } finally { unsubscribe(); client.clear(); }
});
