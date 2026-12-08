// Dobles de hooks/JSX y módulos puros, sin renderer nativo, red ni Android.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const ts = require('typescript');
function load(path, deps = {}) {
  const exports = {};
  vm.runInNewContext(ts.transpileModule(fs.readFileSync(`src/${path}`, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, jsx: ts.JsxEmit.ReactJSX },
  }).outputText, { exports, require: (name) => { assert.ok(name in deps, name); return deps[name]; } });
  return exports;
}
const { organizarTareas } = load('lib/jerarquiaTareas.ts');
const ids = (list) => Array.from(list, (t) => t.id);
const tarea = (id, padre = null, extra = {}) => ({ id, titulo: id, tareaPadreId: padre, proyectoId: 'p1',
  estado: 'PENDIENTE', prioridad: 'MEDIA', subtareas: 0, fechaLimite: null, responsable: null, vencida: false, ...extra });

test('clasificación: solo padres raíz; hijas bajo padre aunque lleguen antes; orden del servidor intacto', () => {
  const data = [tarea('h1', 'p'), tarea('p', null, { subtareas: 1 }), tarea('otra')];
  const result = organizarTareas(data);
  assert.deepEqual(Array.from(result.grupos, (g) => g.padre.id), ['p', 'otra']);
  assert.deepEqual(ids(result.grupos[0].hijos), ['h1']);
  assert.deepEqual(ids(data), ['h1', 'p', 'otra']);
});
test('deduplicación: páginas repetidas y resumen embebido + hija independiente aparecen una sola vez', () => {
  const p = tarea('p', null, { subtareasDetalle: [{ ...tarea('h', 'p'), titulo: 'Antiguo' }] });
  const h = tarea('h', 'p', { titulo: 'Actual' });
  const result = organizarTareas([p, h, p, h]);
  assert.equal(result.grupos.length, 1);
  assert.equal(result.grupos[0].hijos.length, 1);
  assert.equal(result.grupos[0].hijos[0].titulo, 'Actual');
});
test('filtros: no añade hijos embebidos que no acreditan coincidencia; conserva hijas sin padre visible', () => {
  const p = tarea('p', null, { subtareasDetalle: [tarea('no-coincide', 'p')] });
  const result = organizarTareas([p, tarea('coincide', 'p'), tarea('huérfana', 'fuera')], true);
  assert.deepEqual(ids(result.grupos[0].hijos), ['coincide']);
  assert.deepEqual(ids(result.sinPadreVisible), ['huérfana']);
  assert.deepEqual(Array.from(result.grupos, (g) => g.padre.id), ['p']);
});
test('paginación: hija sola no se promueve a raíz; llegada de su padre la anida', () => {
  const h = tarea('h', 'p');
  assert.equal(organizarTareas([h]).grupos.length, 0);
  assert.deepEqual(ids(organizarTareas([h]).sinPadreVisible), ['h']);
  const loaded = organizarTareas([h, tarea('p')]);
  assert.deepEqual(ids(loaded.grupos[0].hijos), ['h']);
  assert.equal(loaded.sinPadreVisible.length, 0);
});
test('resumen embebido no duplica una hija asociada a otro padre en la respuesta actual', () => {
  const result = organizarTareas([tarea('a', null, { subtareasDetalle: [tarea('h', 'a')] }), tarea('b'), tarea('h', 'b')]);
  assert.equal(result.grupos[0].hijos.length, 0);
  assert.deepEqual(ids(result.grupos[1].hijos), ['h']);
});
function ui() {
  let expanded = false;
  return {
    react: { useState: () => [expanded, (fn) => { expanded = fn(expanded); }] },
    'react/jsx-runtime': { jsx: (type, props) => ({ type, props }), jsxs: (type, props) => ({ type, props }) },
    'react-native': { Pressable: 'Pressable', Text: 'Text', View: 'View' },
    './TareaItem': { TareaItem: 'TareaItem' },
  };
}
function find(tree, predicate) {
  if (!tree || typeof tree !== 'object') return undefined;
  if (tree.props && predicate(tree)) return tree;
  return Object.values(tree).map((value) => find(value, predicate)).find(Boolean);
}
test('Lista: expandir/contraer accesible, detalle padre/hija y cambio de estado conservan identidad', () => {
  const mod = load('components/TareaGrupo.tsx', ui());
  const llamadas = [];
  const props = { grupo: organizarTareas([tarea('p', null, { subtareas: 4 }), tarea('h', 'p')]).grupos[0],
    filtradas: true, onAbrir: (id) => llamadas.push(id), onCambiarEstado: (t, e) => llamadas.push([t.id, e]) };
  let tree = mod.TareaGrupo(props);
  const toggle = () => find(tree, (n) => n.props.testID === 'subtareas-expandir-p');
  assert.equal(toggle().props.accessibilityState.expanded, false);
  assert.equal(find(tree, (n) => n.props.testID === 'subtareas-p'), undefined);
  toggle().props.onPress(); tree = mod.TareaGrupo(props);
  assert.equal(toggle().props.accessibilityState.expanded, true);
  const child = find(tree, (n) => n.type === 'TareaItem' && n.props.tarea.id === 'h');
  child.props.onAbrir(); child.props.onCambiarEstado(child.props.tarea, 'HECHA');
  find(tree, (n) => n.type === 'TareaItem' && n.props.tarea.id === 'p').props.onAbrir();
  assert.deepEqual(llamadas, ['h', ['h', 'HECHA'], 'p']);
  toggle().props.onPress(); tree = mod.TareaGrupo(props);
  assert.equal(find(tree, (n) => n.props.testID === 'subtareas-p'), undefined);
});
test('huérfanas: acceso al detalle propio y padre sin inventar fila raíz; solo lectura propagada', () => {
  const mod = load('components/TareaGrupo.tsx', ui());
  const llamadas = [];
  const tree = mod.SubtareasSinPadre({ tareas: [tarea('h', 'p')], soloLectura: true, onAbrir: (id) => llamadas.push(id) });
  const row = find(tree, (n) => n.type === 'TareaItem');
  assert.equal(row.props.soloLectura, true); row.props.onAbrir();
  find(tree, (n) => n.props.accessibilityLabel === 'Ver tarea padre de h').props.onPress();
  assert.deepEqual(llamadas, ['h', 'p']);
});
test('Kanban usa solo clasificación raíz, guarda arrastre y acceso a detalle; Calendario conserva fuente exclusiva', () => {
  const kanban = fs.readFileSync('src/screens/KanbanScreen.tsx', 'utf8');
  assert.match(kanban, /organizarTareas\(tareasQuery.data\?\.datos \?\? \[\]\).grupos.map\(\(grupo\) => grupo.padre\)/);
  assert.match(kanban, /if \(tarea.tareaPadreId !== null\) return;/);
  assert.match(kanban, /navigation.navigate\('TareaDetalle', \{ tareaId: tarea.id \}\)/);
  assert.match(kanban, /Vista parcial/);
  const calendario = fs.readFileSync('src/screens/CalendarioScreen.tsx', 'utf8');
  assert.match(calendario, /obtenerCalendarioCompleto/);
  assert.doesNotMatch(calendario, /listarTareasProyecto/);
});
