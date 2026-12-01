const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');
const file = 'src/preview/rf27/ChatVisualPreview.tsx';
const source = fs.readFileSync(file, 'utf8');
const imports = [];
// Árbol de elementos con hosts RN simulados, NO renderer nativo ni prueba de layout.
const jsx = (type, props) => typeof type === 'function' ? type(props) : { type, props };
const exportsPreview = {};
vm.runInNewContext(ts.transpileModule(source, { compilerOptions: {
  jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022,
} }).outputText, { exports: exportsPreview, require: function requirePreview(name) {
  imports.push(name);
  if (name === '../../components/ChatDisabledComposer') {
    const shared = {};
    vm.runInNewContext(ts.transpileModule(fs.readFileSync('src/components/ChatDisabledComposer.tsx', 'utf8'), {
      compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.CommonJS },
    }).outputText, { exports: shared, require: dependency => requirePreview(
      dependency === '../theme/colors' ? '../../theme/colors' : dependency) });
    return shared;
  }
  if (name === 'react/jsx-runtime') return { jsx, jsxs: jsx, Fragment: 'Fragment' };
  if (name === 'react-native') return { ...Object.fromEntries(
    ['View', 'Text', 'TextInput', 'ScrollView', 'Pressable'].map(x => [x, x])),
  StyleSheet: { create: x => x } };
  if (name === 'react-native-safe-area-context') return { SafeAreaView: 'SafeAreaView' };
  if (name === '../../theme/colors') {
    const out = {};
    vm.runInNewContext(ts.transpileModule(fs.readFileSync('src/theme/colors.ts', 'utf8'), {
      compilerOptions: { module: ts.ModuleKind.CommonJS },
    }).outputText, { exports: out }); return out;
  }
  throw Error(`Importación no autorizada: ${name}`);
} });
function nodes(tree) {
  if (!tree || typeof tree !== 'object') return [];
  if (Array.isArray(tree)) return tree.flatMap(nodes);
  return [tree, ...nodes(tree.props?.children)];
}
function text(tree) {
  if (typeof tree === 'string') return tree;
  if (!tree || typeof tree !== 'object') return '';
  return Array.isArray(tree) ? tree.map(text).join(' ') : text(tree.props?.children);
}
const scenarios = ['acceso-pendiente', 'acceso-denegado', 'asistente-deshabilitado',
  'vacio', 'mensajes', 'carga', 'error', 'proveedor-no-disponible'];
for (const scenario of scenarios) test(`estado local ${scenario}: rotulado, sin eventos ni envío`, () => {
  const tree = exportsPreview.ChatVisualPreview({ scenario });
  const all = nodes(tree), copy = text(tree);
  assert.ok(copy.includes('Vista previa — sin conexión'));
  assert.ok(all.some(x => x.type === 'ScrollView'));
  for (const node of all) {
    assert.ok(!Object.keys(node.props || {}).some(key => /^on[A-Z]/.test(key)));
    assert.notEqual(node.props?.autoFocus, true);
    assert.notEqual(node.props?.allowFontScaling, false);
    const styles = [node.props?.style, node.props?.contentContainerStyle].flat().filter(Boolean);
    for (const style of styles) {
      assert.equal(style.height, undefined); assert.equal(style.position, undefined);
      assert.equal(style.opacity, undefined);
    }
  }
  const hidden = scenarios.indexOf(scenario) < 3;
  assert.equal(copy.includes('Jardín de papel'), !hidden);
  assert.equal(copy.includes('Historial de esta sesión'), !hidden);
  assert.equal(copy.includes('mensaje ficticio'), !hidden && scenario !== 'vacio');
  const fields = all.filter(x => x.type === 'TextInput');
  const buttons = all.filter(x => x.type === 'Pressable');
  assert.equal(fields.length, hidden ? 0 : 1);
  assert.equal(buttons.length, hidden ? 0 : 1);
  for (const field of fields) {
    assert.equal(field.props.editable, false);
    assert.equal(field.props.showSoftInputOnFocus, false);
    assert.equal(field.props.accessibilityState.disabled, true);
    assert.ok(field.props.accessibilityHint); assert.equal(field.props.value, '');
  }
  for (const button of buttons) {
    assert.equal(button.props.disabled, true);
    assert.equal(button.props.accessibilityState.disabled, true);
    assert.ok(button.props.accessibilityLabel); assert.ok(button.props.accessibilityHint);
  }
  assert.equal(all.some(x => x.props?.accessibilityState?.busy), scenario === 'carga');
  if (scenario === 'proveedor-no-disponible') {
    assert.ok(copy.includes('acceso confirmado FICTICIO'));
    assert.ok(copy.includes('No autoriza acceso real'));
  }
});
test('mismo componente cambia de muestra visible a restringida sin retener transcripción', () => {
  exportsPreview.ChatVisualPreview({ scenario: 'mensajes' });
  for (const scenario of scenarios.slice(0, 3)) {
    const copy = text(exportsPreview.ChatVisualPreview({ scenario }));
    assert.ok(!copy.includes('papel')); assert.ok(!copy.includes('Consulta'));
  }
});
test('aislamiento: dependencias cerradas, sin transporte, efectos, persistencia ni host', () => {
  assert.deepEqual([...new Set(imports)].sort(), [
    '../../theme/colors', '../../components/ChatDisabledComposer', 'react-native', 'react-native-safe-area-context', 'react/jsx-runtime',
  ].sort());
  const executable = ts.transpileModule(source, { compilerOptions: {
    jsx: ts.JsxEmit.ReactJSX, removeComments: true,
  } }).outputText;
  assert.doesNotMatch(executable, /\b(fetch|XMLHttpRequest|WebSocket|useEffect|useState|useRef|setTimeout|console|localStorage|sessionStorage|SecureStore|AsyncStorage|ChatHost|AuthContext|confirmarAcceso)\s*[.(]/);
  assert.doesNotMatch(source, /https?:\/\/|onPress=|onSubmitEditing=|onChangeText=/);
});
function files(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
    const next = path.join(dir, entry.name);
    return entry.isDirectory() ? files(next) : /\.[jt]sx?$/.test(next) ? [next] : [];
  });
}
test('preview inactivo: ningún archivo productivo ni barrel importa o registra la muestra', () => {
  const production = ['App.tsx', 'index.ts', ...files('src')]
    .filter(name => !name.replaceAll('\\', '/').startsWith('src/preview/'));
  for (const name of production) assert.doesNotMatch(fs.readFileSync(name, 'utf8'),
    /ChatVisualPreview|PreviewDisabledComposer|PreviewHistory|preview\/rf27|preview\\rf27/, name);
});
