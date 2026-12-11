const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const ts = require('typescript');
const jsx = { jsx: (type, props) => ({ type, props }), jsxs: (type, props) => ({ type, props }) };
function nodes(t) { return !t || typeof t !== 'object' ? [] : Array.isArray(t) ? t.flatMap(nodes) : [t, ...nodes(t.props?.children)]; }
function fixture(props = {}, forwarded = { current: null }) {
  let cursor = 0, focusCalls = 0, focused = true;
  const values = [], changes = [];
  const react = { forwardRef: f => f, useCallback: f => f,
    useRef: initial => { const i = cursor++; return values[i] ??= { current: initial }; },
    useState: initial => { const i = cursor++; if (!(i in values)) values[i] = initial; return [values[i], v => { values[i] = typeof v === 'function' ? v(values[i]) : v; }]; } };
  const exports = {}, deps = { react, 'react/jsx-runtime': jsx,
    'react-native': { TextInput: 'TextInput', Pressable: 'Pressable', Text: 'Text', View: 'View' },
    '@expo/vector-icons': { Ionicons: 'Ionicons' }, '../theme/colors': { colors: { primary: '#245B4A', text: '#34413A' } } };
  vm.runInNewContext(ts.transpileModule(fs.readFileSync('src/components/FormField.tsx', 'utf8'), {
    compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
  }).outputText, { exports, require: x => { assert.ok(x in deps, x); return deps[x]; } });
  const nativeInput = { isFocused: () => focused, focus: () => { focusCalls++; } };
  const inputProps = { label: 'Nueva contraseña', secureTextEntry: true, value: 'Fixture-123', onChangeText: v => changes.push(v), ...props };
  const render = () => { cursor = 0; const tree = exports.FormField(inputProps, forwarded); nodes(tree).find(n => n.type === 'TextInput').props.ref(nativeInput); return tree; };
  return { render, props: inputProps, changes, forwarded, focusCalls: () => focusCalls, blur: () => { focused = false; } };
}
const input = t => nodes(t).find(n => n.type === 'TextInput');
const eye = t => nodes(t).find(n => n.type === 'Pressable');
test('contraseña oculta por defecto; ojo accesible muestra y vuelve a ocultar sin alterar valor', () => {
  const f = fixture(); let tree = f.render(); assert.equal(input(tree).props.secureTextEntry, true);
  assert.equal(eye(tree).props.accessibilityLabel, 'Mostrar nueva contraseña');
  eye(tree).props.onPress(); tree = f.render(); assert.equal(input(tree).props.secureTextEntry, false);
  assert.equal(input(tree).props.value, 'Fixture-123'); assert.equal(eye(tree).props.accessibilityLabel, 'Ocultar nueva contraseña');
  eye(tree).props.onPress(); tree = f.render(); assert.equal(input(tree).props.secureTextEntry, true);
  assert.deepEqual(f.changes, []);
});
test('dos campos/confirmación tienen toggles independientes y conservan sus valores', () => {
  const a = fixture(), b = fixture({ label: 'Confirmar nueva contraseña', value: 'Confirmacion-456' });
  eye(a.render()).props.onPress(); assert.equal(input(a.render()).props.secureTextEntry, false);
  assert.equal(input(b.render()).props.secureTextEntry, true);
  eye(b.render()).props.onPress(); eye(a.render()).props.onPress();
  assert.equal(input(a.render()).props.secureTextEntry, true); assert.equal(input(b.render()).props.secureTextEntry, false);
  assert.equal(input(b.render()).props.value, 'Confirmacion-456');
});
test('no cambia el TextInput ni su ref; mantiene foco y callbacks existentes', () => {
  let focusEvents = 0; const f = fixture({ onFocus: () => focusEvents++, onSubmitEditing: () => 'enviar' });
  const tree = f.render(), ref = f.forwarded.current;
  input(tree).props.onFocus({}); eye(tree).props.onPress();
  assert.equal(f.forwarded.current, ref); assert.equal(f.focusCalls(), 1); assert.equal(focusEvents, 1);
  assert.equal(input(f.render()).props.onSubmitEditing(), 'enviar');
});
test('ojo en campo sin foco no fuerza teclado; no es acción de envío', () => {
  const f = fixture(); const tree = f.render(); f.blur(); eye(tree).props.onPress(); assert.equal(f.focusCalls(), 0); assert.deepEqual(f.changes, []);
});
test('campo bloqueado deshabilita ojo y su handler tampoco cambia visibilidad', () => {
  const f = fixture({ editable: false }); const tree = f.render();
  assert.equal(eye(tree).props.disabled, true); eye(tree).props.onPress(); assert.equal(input(f.render()).props.secureTextEntry, true);
});
test('campo normal no agrega ojo y preserva props/estilo/error', () => {
  const style = { fontSize: 20 }, f = fixture({ label: 'Correo', secureTextEntry: undefined, keyboardType: 'email-address', style, error: 'Revisa el correo' });
  const tree = f.render(); assert.equal(eye(tree), undefined); assert.equal(input(tree).props.keyboardType, 'email-address');
  assert.ok(input(tree).props.style.includes(style)); assert.ok(nodes(tree).some(n => n.props?.children === 'Revisa el correo'));
});
test('inventario real acotado: 8 passwords en Login/Registro/Perfil/Cambio/Reset usan FormField', () => {
  const counts = {};
  for (const file of ['LoginScreen.tsx', 'RegistroScreen.tsx', 'PerfilScreen.tsx', 'RecuperacionScreen.tsx']) {
    const source = ts.createSourceFile(file, fs.readFileSync(`src/screens/${file}`, 'utf8'), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
    counts[file] = 0;
    const visit = n => {
      if (ts.isJsxSelfClosingElement(n) || ts.isJsxOpeningElement(n)) {
        if (n.attributes.properties.some(p => p.name?.getText(source) === 'secureTextEntry')) {
          assert.equal(n.tagName.getText(source), 'FormField'); counts[file]++;
        }
      }
      ts.forEachChild(n, visit);
    }; visit(source);
  }
  assert.deepEqual(counts, { 'LoginScreen.tsx': 1, 'RegistroScreen.tsx': 2, 'PerfilScreen.tsx': 3, 'RecuperacionScreen.tsx': 2 });
});
test('ojo usa iconos instalados, área48dp y padding que no tapa el texto', () => {
  const tree = fixture().render(); assert.equal(eye(tree).props.style.minWidth, 48); assert.equal(eye(tree).props.style.minHeight, 48);
  assert.ok(input(tree).props.style.some(s => s?.paddingRight === 64));
  assert.equal(nodes(tree).find(n => n.type === 'Ionicons').props.name, 'eye-outline');
});
