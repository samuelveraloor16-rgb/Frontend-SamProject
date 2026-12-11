const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const ts = require('typescript');
function load(path, deps) { const exports = {}; vm.runInNewContext(ts.transpileModule(fs.readFileSync(`src/${path}`, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, jsx: ts.JsxEmit.ReactJSX } }).outputText, { exports, require: n => { assert.ok(n in deps, n); return deps[n]; }, Set, Map, Error }); return exports; }
const plain = x => JSON.parse(JSON.stringify(x));
test('API usa GET paginado y POST de etiqueta del espacio, sin alterar tareas', async () => {
  const calls = []; const api = load('api/etiquetas.ts', { './client': { request: async (...a) => { calls.push(plain(a)); if (a[0].includes('error')) throw new Error('409'); return {}; } } });
  await api.listarEtiquetasEspacio('s/1', 2); await api.crearEtiquetaEspacio('s/1', 'Diseño', '#D5C78E');
  assert.deepEqual(calls, [['/espacios/s%2F1/etiquetas?pageSize=100&page=2'], ['/espacios/s%2F1/etiquetas', { method: 'POST', body: { nombre: 'Diseño', color: '#D5C78E' } }]]);
  await assert.rejects(api.crearEtiquetaEspacio('error', 'Diseño', '#D5C78E'), /409/);
});
function harness() {
  let i = 0, options, alive = true, selected = [], started = 0, ended = 0, denied = 0, next = 0; const slots = [], sent = [], invalid = [];
  const query = { isSuccess: true, isError: false, isLoading: false, hasNextPage: true, fetchNextPage: () => next++, data: { pages: [{ datos: [{ id: 'e1', nombre: 'Existente', color: null }] }] }, refetch: () => {} };
  const react = { useState(init) { const n = i++; if (!(n in slots)) slots[n] = typeof init === 'function' ? init() : init; return [slots[n], v => { slots[n] = typeof v === 'function' ? v(slots[n]) : v; }]; }, useRef(init) { const n = i++; return slots[n] ??= { current: init }; } };
  const jsx = { jsx: (type, props) => ({ type, props }), jsxs: (type, props) => ({ type, props }) };
  let version = 1; let props = {};
  const C = load('components/SelectorEtiquetasTarea.tsx', { react, 'react/jsx-runtime': jsx, 'react-native': { ActivityIndicator: 'ActivityIndicator', Text: 'Text', TextInput: 'TextInput', Pressable: 'Pressable', View: 'View' }, '@tanstack/react-query': { useQueryClient: () => ({ invalidateQueries: x => invalid.push(plain(x.queryKey)) }), useInfiniteQuery: () => query, useMutation: o => { options = o; return { isPending: false, mutate: op => sent.push(op) }; } }, '../api/etiquetas': {}, '../api/tokenStorage': { getTokenVersion: () => version }, '../api/client': { mensajeDeError: () => 'Error' }, '../lib/accionesProyecto': { accesoDenegado: e => [403, 404].includes(e.statusCode), resultadoIncierto: e => e.statusCode === 0 || e.statusCode >= 500 || !e.statusCode }, '../lib/useGuardaContexto': { useGuardaContexto: () => ({ capturar: () => () => alive }) } }).SelectorEtiquetasTarea;
  function render() { i = 0; return C({ espacioId: 's1', proyectoId: 'p1', seleccionadas: selected, disabled: false, onSeleccionar: v => selected = plain(v), onInicio: () => { started++; return () => ended++; }, onAccesoPerdido: () => denied++, ...props }); }
  function all(x) { return !x || typeof x !== 'object' ? [] : [x, ...Object.values(x).flatMap(all)]; }
  function button(tree, label) { return all(tree).find(x => x.type === 'Pressable' && (x.props.accessibilityLabel === label || all(x.props.children).some(y => y.type === 'Text' && y.props.children === label))); }
  function input(tree) { return all(tree).find(x => x.type === 'TextInput'); }
  function start(nombre = 'Nueva') { button(render(), 'Crear etiqueta').props.onPress(); input(render()).props.onChangeText(nombre); button(render(), 'Guardar etiqueta').props.onPress(); }
  return { render, button, input, start, sent, invalid, query, get options() { return options; }, selected: () => selected, counts: () => ({ started, ended, denied, next }), leave: () => alive = false, session: () => version++, props: v => props = v, select: v => selected = v };
}
test('selector pagina y selecciona existente; alta solo con nombre y evita doble POST', () => {
  const h = harness(); h.button(h.render(), 'Etiqueta Existente').props.onPress(); assert.deepEqual(h.selected(), ['e1']);
  h.button(h.render(), 'Cargar más etiquetas').props.onPress(); assert.equal(h.counts().next, 1);
  h.button(h.render(), 'Crear etiqueta').props.onPress(); assert.equal(h.button(h.render(), 'Guardar etiqueta').props.disabled, true);
  h.input(h.render()).props.onChangeText('  Nueva  '); const save = h.button(h.render(), 'Guardar etiqueta'); save.props.onPress(); save.props.onPress();
  assert.equal(h.sent.length, 1); assert.equal(h.sent[0].nombre, 'Nueva'); assert.equal(h.counts().started, 1);
  h.options.onSuccess({ id: 'e2', nombre: 'Nueva', color: '#D5C78E' }, h.sent[0]); h.options.onSettled(null, null, h.sent[0]);
  assert.deepEqual(h.selected(), ['e1', 'e2']); assert.deepEqual(h.invalid, [['etiquetas', 's1']]); assert.equal(h.counts().ended, 1); assert.ok(h.button(h.render(), 'Etiqueta Nueva'));
});
test('409 es explícito; 503 bloquea reenvío y no selecciona éxito inventado', () => {
  for (const status of [409, 503]) { const h = harness(); h.start(); h.options.onError({ statusCode: status }, h.sent[0]); h.options.onSettled(null, null, h.sent[0]); const tree = h.render(); assert.deepEqual(h.selected(), []); assert.ok(JSON.stringify(tree).includes(status === 409 ? 'Ya existe una etiqueta' : 'No se pudo confirmar')); if (status === 503) assert.equal(h.button(tree, 'Guardar etiqueta').props.disabled, true); }
});
test('acceso perdido revoca formulario; éxito tardío no selecciona en otra pantalla', () => {
  const a = harness(); a.start(); a.options.onError({ statusCode: 403 }, a.sent[0]); assert.equal(a.counts().denied, 1);
  const b = harness(); b.start(); b.leave(); b.options.onSuccess({ id: 'e2', nombre: 'Nueva' }, b.sent[0]); b.options.onSettled(null, null, b.sent[0]); assert.deepEqual(b.selected(), []); assert.deepEqual(b.invalid, [['etiquetas', 's1']]); assert.equal(b.counts().ended, 1);
});
test('asignadas fuera de página conservan nombre, quitar no pierde otras; máximo20 y solo lectura', () => {
  const h = harness(); h.props({ actuales: [{ id: 'e99', nombre: 'Actual fuera de página' }] }); h.select(['e99', 'e1']);
  h.button(h.render(), 'Etiqueta Actual fuera de página').props.onPress(); assert.deepEqual(h.selected(), ['e1']);
  h.select(Array.from({ length: 20 }, (_, i) => `e${i}`));
  assert.equal(h.button(h.render(), 'Etiqueta Actual fuera de página').props.disabled, true);
  assert.equal(h.button(h.render(), 'Etiqueta Existente').props.disabled, false);
  h.props({ disabled: true }); assert.equal(h.button(h.render(), 'Etiqueta Existente').props.disabled, true);
});
test('cambiar sesión descarta selección de un alta tardía aunque siga enfocada', () => {
  const h = harness(); h.start(); h.session(); h.options.onSuccess({ id: 'e2', nombre: 'Nueva' }, h.sent[0]);
  assert.deepEqual(h.selected(), []); assert.deepEqual(h.invalid, [['etiquetas', 's1']]);
});
