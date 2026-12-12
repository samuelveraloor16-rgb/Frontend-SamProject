// JSX/gestos simulados: no renderer nativo, medidas físicas ni red.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const ts = require('typescript');

function harness() {
  const handlers = {};
  const pan = {};
  for (const name of ['activateAfterLongPress', 'enabled', 'onStart', 'onUpdate', 'onEnd', 'onFinalize']) {
    pan[name] = value => { handlers[name] = value; return pan; };
  }
  const deps = {
    react: {}, 'react/jsx-runtime': { jsx: (type, props) => ({ type, props }), jsxs: (type, props) => ({ type, props }) },
    'react-native': { View: 'View', Text: 'Text', Pressable: 'Pressable' },
    '@expo/vector-icons': { Ionicons: 'Ionicons' }, '@react-navigation/native': {}, '@tanstack/react-query': {},
    'react-native-gesture-handler': { Gesture: { Pan: () => pan }, GestureDetector: 'GestureDetector' },
    'react-native-reanimated': { default: { View: 'AnimatedView' }, runOnJS: fn => fn, useAnimatedStyle: fn => fn() },
    '../api/espacios': {}, '../api/tareas': {}, '../api/proyectos': {}, '../api/client': {},
    '../lib/format': { formatFechaLimite: value => value }, '../lib/accionesProyecto': {}, '../lib/jerarquiaTareas': {},
    '../theme/colors': { colors: {} }, '../components/ScreenHeader': {},
    '../components/PrioridadBadge': { PrioridadBadge: 'PrioridadBadge' },
  };
  const exports = {};
  // Expone funciones privadas solo dentro del VM de pruebas, no en la app.
  const source = fs.readFileSync('src/screens/KanbanScreen.tsx', 'utf8') +
    '\nexport { ContenidoTarjeta, TarjetaArrastrable, TarjetaFlotante, VistaPlaceholder };';
  vm.runInNewContext(ts.transpileModule(source, { compilerOptions: {
    module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, jsx: ts.JsxEmit.ReactJSX,
  } }).outputText, { exports, require: name => { assert.ok(name in deps, name); return deps[name]; } });
  return { ...exports, handlers };
}
function nodes(tree) {
  return !tree || typeof tree !== 'object' ? [] : [tree, ...Object.values(tree).flatMap(nodes)];
}
const tarea = { id: 't1', titulo: 'Revisar entrega', prioridad: 'URGENTE', estado: 'PENDIENTE',
  fechaLimite: '2026-12-31', responsable: { nombre: 'Nombre responsable' }, vencida: true,
  etiquetas: [{ id: 'id-privado-1', nombre: 'Entrega final extensa', color: '#ffffff' },
    { id: 'id-privado-2', nombre: 'Revisión', color: '#000000' }] };

test('RF12 Kanban: nombres reales en línea compacta y accesibilidad completa, también flotante', () => {
  const h = harness();
  for (const flotante of [false, true]) {
    const tree = h.ContenidoTarjeta({ tarea, flotante });
    const etiqueta = nodes(tree).find(n => n.props?.accessibilityLabel?.startsWith('Etiquetas:'));
    assert.equal(etiqueta.props.children, 'Entrega final extensa, Revisión');
    assert.equal(etiqueta.props.accessibilityLabel, 'Etiquetas: Entrega final extensa, Revisión');
    assert.equal(etiqueta.props.numberOfLines, 1); assert.equal(etiqueta.props.ellipsizeMode, 'tail');
    assert.ok(nodes(tree).some(n => n.type === 'PrioridadBadge' && n.props.prioridad === 'URGENTE'));
    assert.ok(nodes(tree).some(n => n.type === 'Text' && n.props.children === tarea.fechaLimite));
    const visible = nodes(tree).filter(n => n.type === 'Text').map(n => n.props.children).join(' ');
    assert.ok(!visible.includes('id-privado'));
    assert.ok(!nodes(tree).some(n => n.type === 'Pressable')); // sin blancos táctiles nuevos
  }
});

test('RF12 Kanban: sin etiquetas no hay fila ni texto ficticio', () => {
  const h = harness();
  for (const etiquetas of [[], undefined]) {
    const tree = h.ContenidoTarjeta({ tarea: { ...tarea, etiquetas } });
    assert.ok(!nodes(tree).some(n => n.props?.accessibilityLabel?.startsWith('Etiquetas:')));
  }
});

test('Kanban conserva 108px en tarjeta, flotante y placeholder; click y callbacks de arrastre/cancelación intactos', () => {
  const h = harness(), calls = [];
  const tree = h.TarjetaArrastrable({ tarea, origen: 'PENDIENTE', ancho: 88, deshabilitada: false,
    onAbrir: t => calls.push(['abrir', t.id]), onIniciar: (t, o, x, y) => calls.push(['inicio', t.id, o, x, y]),
    onMover: (x, y) => calls.push(['mover', x, y]), onFinalizar: x => calls.push(['fin', x]),
  });
  assert.equal(tree.props.children.props.style.height, 108);
  const button = nodes(tree).find(n => n.type === 'Pressable');
  assert.equal(button.props.accessibilityLabel, 'Abrir tarea Revisar entrega. Etiquetas: Entrega final extensa, Revisión');
  button.props.onPress(); assert.deepEqual(calls.pop(), ['abrir', 't1']);
  assert.equal(h.handlers.activateAfterLongPress, 220); assert.equal(h.handlers.enabled, true);
  h.handlers.onStart({ absoluteX: 22, absoluteY: 33 });
  h.handlers.onUpdate({ absoluteX: 44, absoluteY: 55 });
  h.handlers.onEnd({ absoluteX: 66 }); h.handlers.onFinalize();
  assert.deepEqual(calls.slice(0, 3), [['inicio', 't1', 'PENDIENTE', 22, 33], ['mover', 44, 55], ['fin', 66]]);
  assert.ok(Number.isNaN(calls[3][1]));
  const floating = h.TarjetaFlotante({ tarea, ancho: 88, x: { value: 50 }, y: { value: 50 } });
  assert.equal(floating.props.style[0].height, 108); assert.equal(floating.props.pointerEvents, 'none');
  assert.equal(h.VistaPlaceholder({ alto: 108 }).props.style.height, 108);
  h.TarjetaArrastrable({ tarea, origen: 'PENDIENTE', ancho: 88, deshabilitada: true });
  assert.equal(h.handlers.enabled, false);
});
