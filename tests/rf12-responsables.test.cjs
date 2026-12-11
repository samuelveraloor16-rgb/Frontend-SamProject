// Dobles de hooks/JSX; el directorio real se verifica separadamente en QA HTTP/SQL.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const ts = require('typescript');
const plain = x => JSON.parse(JSON.stringify(x));
function load(path, deps) {
  const exports = {};
  vm.runInNewContext(ts.transpileModule(fs.readFileSync(`src/${path}`, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, jsx: ts.JsxEmit.ReactJSX } }).outputText,
    { exports, require: n => { assert.ok(n in deps, n); return deps[n]; } });
  return exports;
}
function harness() {
  let i = 0, opts, version = 1, alive = true, next = 0, retry = 0;
  const slots = [], chosen = [], calls = [];
  let props = { espacioId: 's1', proyectoId: 'p1', disabled: false, valor: { id: 'id-no-visible', nombre: 'Nombre actual', email: 'actual@invalid.test' } };
  const query = { isSuccess: true, isLoading: false, isError: false, hasNextPage: true, isFetching: false,
    data: { pages: [{ datos: [{ usuarioId: 'u-espacio', nombre: 'Miembro solo del espacio', email: 'miembro@invalid.test', rol: 'MIEMBRO' }], meta: { pagina: 1, totalPaginas: 2 } }] },
    fetchNextPage: () => next++, refetch: () => retry++ };
  const react = {
    useLayoutEffect(fn) { fn(); },
    useState(init) { const n = i++; if (!(n in slots)) slots[n] = typeof init === 'function' ? init() : init; return [slots[n], v => slots[n] = typeof v === 'function' ? v(slots[n]) : v]; },
    useRef(init) { const n = i++; return slots[n] ??= { current: init }; },
  };
  const C = load('components/SelectorResponsableTarea.tsx', {
    react, 'react/jsx-runtime': { jsx: (type, props) => ({ type, props }), jsxs: (type, props) => ({ type, props }) },
    'react-native': Object.fromEntries(['ActivityIndicator','Modal','Pressable','ScrollView','Text','View'].map(n => [n,n])),
    '@tanstack/react-query': { useInfiniteQuery: o => { opts = o; return query; } },
    '../api/espacios': { listarMiembrosEspacio: (...a) => calls.push(a) },
    '../api/tokenStorage': { getTokenVersion: () => version }, '../api/client': { mensajeDeError: () => 'No disponible' },
    '../lib/useGuardaContexto': { useGuardaContexto: () => ({ capturar: () => () => alive }) },
  }).SelectorResponsableTarea;
  const render = () => { i = 0; return C({ ...props, onSeleccionar: value => chosen.push(plain(value)) }); };
  const all = x => !x || typeof x !== 'object' ? [] : [x,...Object.values(x).flatMap(all)];
  const field = label => all(render()).find(x => x.props?.accessibilityLabel === label || (x.type === 'Pressable' && all(x.props.children).some(y => y.type === 'Text' && y.props.children === label)));
  const texts = () => all(render()).filter(x => x.type === 'Text').map(x => JSON.stringify(x.props.children)).join(' ');
  return { render, field, texts, chosen, calls, query, props: v => props = { ...props,...v }, get opts() { return opts; }, next: () => next, retry: () => retry, session: () => version++, leave: () => alive = false };
}
test('consulta solo al abrir; GET por espacio paginado y señal, jamás gestión de roles', () => {
  const h = harness(); h.render(); assert.equal(h.opts.enabled,false);
  h.field('Responsable: Nombre actual').props.onPress(); h.render(); assert.equal(h.opts.enabled,true);
  const signal = {}; h.opts.queryFn({ pageParam: 2, signal });
  assert.deepEqual(h.calls, [['s1',2,signal]]);
  assert.equal(h.opts.getNextPageParam({ meta: { pagina:1,totalPaginas:2 } }),2);
  assert.equal(h.opts.getNextPageParam({ meta: { pagina:2,totalPaginas:2 } }),undefined);
  h.field('Cargar más miembros').props.onPress(); assert.equal(h.next(),1);
  assert.ok(h.opts.queryKey.includes('s1') && h.opts.queryKey.includes('p1') && h.opts.queryKey.includes(1));
});
test('nombre actual fuera de página visible sin UUID; selecciona miembro del espacio y desasigna', () => {
  const h = harness(); assert.match(h.texts(),/Nombre actual/); assert.doesNotMatch(h.texts(),/id-no-visible/);
  h.field('Asignar a Miembro solo del espacio').props.onPress();
  assert.deepEqual(h.chosen,[{ id:'u-espacio',nombre:'Miembro solo del espacio',email:'miembro@invalid.test' }]);
  h.field('Sin responsable').props.onPress(); assert.equal(h.chosen[1],null);
  h.props({ filtro:true }); h.field('Todos').props.onPress(); assert.equal(h.chosen[2],null);
});
test('error con datos retenidos no ofrece miembros; reintento explícito, sin asignación falsa', () => {
  const h = harness(); h.query.isError = true; h.query.error = { statusCode:403 }; h.render();
  assert.equal(h.field('Asignar a Miembro solo del espacio'),undefined);
  h.field('Reintentar miembros').props.onPress(); assert.equal(h.retry(),1); assert.equal(h.chosen.length,0);
});
test('solo lectura, cambio sesión/contexto y pérdida foco bloquean incluso handlers antiguos', () => {
  for (const reason of ['disabled','session','context','leave']) {
    const h = harness(); const old = h.field('Asignar a Miembro solo del espacio').props.onPress;
    if (reason === 'disabled') h.props({ disabled:true });
    if (reason === 'context') h.props({ espacioId:'s2',proyectoId:'p2' });
    if (reason === 'session') h.session();
    if (reason === 'leave') h.leave();
    h.render(); old(); assert.equal(h.chosen.length,0,reason);
  }
});
