const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const ts = require('typescript');
const jsx = { jsx: (type, props) => ({ type, props }), jsxs: (type, props) => ({ type, props }) };
const all = x => !x || typeof x !== 'object' ? [] : [x, ...Object.values(x).flatMap(all)];
const find = (tree, label) => all(tree).find(x => x.props?.accessibilityLabel === label);
function load(file, deps) {
  const exports = {};
  vm.runInNewContext(ts.transpileModule(fs.readFileSync(file, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX } }).outputText, { exports, require: n => { assert.ok(n in deps, n); return deps[n]; } });
  return exports;
}
class ApiRequestError extends Error { constructor(statusCode) { super(); this.statusCode = statusCode; } }
const catalogo = { version: 'a'.repeat(64), plantillas: ['proyecto-universitario', 'tesis', 'desarrollo-software', 'organizacion-eventos'].map((id, i) => ({ id, nombre: `Plantilla ${i}`, tareas: [`Tarea ${i} A`, `Tarea ${i} B`] })) };
function harness() {
  let opts, version = 1; const changes = [];
  const q = { isSuccess: true, isFetching: false, isError: false, data: catalogo };
  const C = load('src/components/SelectorPlantillaProyecto.tsx', { 'react/jsx-runtime': jsx, 'react-native': Object.fromEntries(['View','Text','Pressable','ActivityIndicator'].map(x => [x,x])), '@tanstack/react-query': { useQuery: o => { opts = o; return q; } }, '../api/proyectos': { obtenerPlantillas: signal => signal }, '../api/client': { ApiRequestError, mensajeDeError: () => 'Error' }, '../api/tokenStorage': { getTokenVersion: () => version }, '../theme/colors': { colors: {} } }).SelectorPlantillaProyecto;
  const props = { espacioId: 'espacio', generacion: 0, valor: null, onChange: v => changes.push(v), disabled: false };
  return { render: () => C(props), props, q, changes, setVersion: v => { version = v; }, get opts() { return opts; } };
}
test('cuatro previews exactas conservan orden y versión del servidor', () => {
  const h = harness(); let tree = h.render();
  for (let i = 0; i < 4; i++) {
    find(tree, `Plantilla ${i}`).props.onPress();
    h.props.valor = h.changes.at(-1); tree = h.render();
    assert.equal(h.props.valor.version, catalogo.version); assert.equal(h.props.valor.id, catalogo.plantillas[i].id);
    const texts = all(tree).filter(x => x.type === 'Text').map(x => JSON.stringify(x.props.children)).join(' ');
    assert.ok(texts.indexOf(`Tarea ${i} A`) < texts.indexOf(`Tarea ${i} B`));
  }
  assert.equal(h.opts.retry, false); assert.deepEqual(Array.from(h.opts.queryKey), ['plantillas-proyectos', 1, 'espacio', 0]);
});
test('404 y errores ocultan catálogo sin bloquear desde cero; respuesta vieja no selecciona', () => {
  const h = harness(); h.q.isSuccess = false; h.q.isError = true; h.q.error = new ApiRequestError(404);
  let tree = h.render(); assert.ok(JSON.stringify(tree).includes('aún no están disponibles')); assert.ok(find(tree, 'Comenzar desde cero'));
  find(tree, 'Comenzar desde cero').props.onPress(); assert.equal(h.changes.length, 1);
  h.q.error = new ApiRequestError(401); tree = h.render(); assert.ok(!find(tree, 'Plantilla 0'));
  h.q.isError = false; h.q.isSuccess = true; tree = h.render(); h.setVersion(2); find(tree, 'Plantilla 0').props.onPress(); assert.equal(h.changes.length, 1);
  h.render(); assert.equal(h.opts.queryKey[1], 2);
});
