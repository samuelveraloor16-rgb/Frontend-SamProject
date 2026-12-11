const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const ts = require('typescript');
function load(path, deps) { const exports = {}; vm.runInNewContext(ts.transpileModule(fs.readFileSync(`src/${path}`, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, jsx: ts.JsxEmit.ReactJSX } }).outputText, { exports, require: n => { assert.ok(n in deps, n); return deps[n]; }, Set }); return exports; }
const plain = x => JSON.parse(JSON.stringify(x));
test('traslado invoca ruta contractual y propaga rechazo', async () => {
  const calls = [];
  const api = load('api/tareas.ts', { './client': { request: async (...args) => { calls.push(plain(args)); if (args[0].includes('bad')) throw new Error('400'); return { proyectoId: 'p2' }; } }, './espacios': { queryString: () => '' } });
  assert.equal((await api.moverTarea('t/1', 'p2')).proyectoId, 'p2');
  assert.deepEqual(calls[0], ['/tareas/t%2F1/mover', { method: 'POST', body: { proyectoId: 'p2' } }]);
  await assert.rejects(api.moverTarea('bad', 'p2'), /400/);
});
function harness() {
  let i = 0, options, alive = true; const slots = [], alerts = [], sent = [], invalid = [], nav = [];
  const query = { isLoading: false, isError: false, data: { pages: [{ datos: [
    { id: 'p1', nombre: 'Origen', espacioId: 's1', archivado: false },
    { id: 'p2', nombre: 'Destino', espacioId: 's1', archivado: false },
    { id: 'p3', nombre: 'Archivado', espacioId: 's1', archivado: true },
    { id: 'p4', nombre: 'Otro espacio', espacioId: 's2', archivado: false },
  ] }] }, refetch() {}, hasNextPage: false };
  const react = { useLayoutEffect(fn) { fn(); }, useState(init) { const n = i++; if (!(n in slots)) slots[n] = typeof init === 'function' ? init() : init; return [slots[n], v => slots[n] = typeof v === 'function' ? v(slots[n]) : v]; }, useRef(init) { const n = i++; return slots[n] ??= { current: init }; } };
  const jsx = { jsx: (type, props) => ({ type, props }), jsxs: (type, props) => ({ type, props }) };
  const C = load('components/MoverTarea.tsx', { react, 'react/jsx-runtime': jsx, 'react-native': { Alert: { alert: (...a) => alerts.push(a) }, Text: 'Text', Pressable: 'Pressable', View: 'View' }, '@react-navigation/native': { useNavigation: () => ({ replace: (...a) => nav.push(plain(a)) }) }, '@tanstack/react-query': { useQueryClient: () => ({ invalidateQueries: async x => invalid.push(plain(x.queryKey)) }), useInfiniteQuery: () => query, useMutation: o => { options = o; return { isPending: false, mutate: op => sent.push(op) }; } }, '../api/proyectos': {}, '../api/tareas': {}, '../api/client': { mensajeDeError: () => 'Error' }, '../lib/accionesProyecto': { accesoDenegado: e => [403, 404].includes(e.statusCode), resultadoIncierto: e => e.statusCode === 0 || e.statusCode >= 500 }, '../lib/useGuardaContexto': { useGuardaContexto: () => ({ capturar: () => () => alive }) } }).MoverTarea;
  let props = { tareaId: 't1', proyectoId: 'p1', espacioId: 's1', bloqueado: false };
  function render() { i = 0; return C(props); }
  function all(x) { return !x || typeof x !== 'object' ? [] : [x, ...Object.values(x).flatMap(all)]; }
  function button(tree, label) { return all(tree).find(x => x.type === 'Pressable' && (x.props.accessibilityLabel === label || all(x.props.children).some(y => y.type === 'Text' && y.props.children === label))); }
  return { render, button, alerts, sent, invalid, nav, query, get options() { return options; }, setBlocked: v => props = { ...props, bloqueado: v }, leave: () => alive = false };
}
test('solo destinos activos del espacio, confirmación, un solo POST y navegación tras respuesta confirmada', async () => {
  const h = harness(); h.button(h.render(), 'Mover a otro proyecto').props.onPress(); let tree = h.render();
  assert.ok(h.button(tree, 'Mover a Destino')); assert.equal(h.button(tree, 'Mover a Archivado'), undefined); assert.equal(h.button(tree, 'Mover a Otro espacio'), undefined);
  h.button(tree, 'Mover a Destino').props.onPress(); assert.equal(h.sent.length, 0); h.alerts[0][2][1].onPress(); h.alerts[0][2][1].onPress(); assert.equal(h.sent.length, 1);
  await h.options.onSuccess({ proyectoId: 'p2' }, h.sent[0]); assert.deepEqual(h.nav, [['Proyecto', { proyectoId: 'p2' }]]); assert.ok(h.invalid.some(k => k[0] === 'progreso' && k[1] === 'p1')); assert.ok(h.invalid.some(k => k[0] === 'progreso' && k[1] === 'p2'));
});
test('alerta antigua no envía al perder contexto o al aparecer cambios sin guardar', () => {
  for (const reason of ['salir', 'editar']) { const h = harness(); h.button(h.render(), 'Mover a otro proyecto').props.onPress(); h.button(h.render(), 'Mover a Destino').props.onPress(); if (reason === 'salir') h.leave(); else { h.setBlocked(true); h.render(); } h.alerts[0][2][1].onPress(); assert.equal(h.sent.length, 0); }
});
test('resultado incierto bloquea reenvío y no navega', async () => {
  const h = harness(); h.button(h.render(), 'Mover a otro proyecto').props.onPress(); h.button(h.render(), 'Mover a Destino').props.onPress(); h.alerts[0][2][1].onPress(); h.options.onError({ statusCode: 503 }, h.sent[0]); h.options.onSettled(); const tree = h.render(); assert.equal(h.button(tree, 'Mover a Destino').props.disabled, true); assert.equal(h.nav.length, 0); assert.ok(h.invalid.length > 0);
});
