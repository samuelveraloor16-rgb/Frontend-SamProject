/** Dobles de hooks/puente nativo: prueba handlers reales, NO renderer ni QA nativo. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const ts = require('typescript');

function load(file, deps = {}) {
  const exports = {};
  vm.runInNewContext(ts.transpileModule(fs.readFileSync(file, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX },
  }).outputText, { exports, Date, require: (name) => {
    assert.ok(name in deps, name); return deps[name];
  } });
  return exports;
}
// Fixture UTC para conservar las expectativas históricas del puente; fechas-movil cubre IANA/DST.
const fechas = load('src/lib/fechas.ts');
const fecha = load('src/lib/fechaEntrada.ts', { './fechas': {
  claveDia: value => fechas.claveDia(value, 'UTC'), inicioDiaAIso: value => fechas.inicioDiaAIso(value, 'UTC'),
} });

function field(platform, initial = '') {
  let cursor = 0;
  const slots = [];
  const effects = [];
  const dialogs = [];
  const changes = [];
  let cleanup;
  let dismissals = 0;
  const jsx = (type, props) => ({ type, props });
  const react = {
    useState(initial) {
      const i = cursor++;
      if (!(i in slots)) slots[i] = initial;
      return [slots[i], (next) => { slots[i] = next; }];
    },
    useRef(initial) { const i = cursor++; return slots[i] ??= { current: initial }; },
    useCallback(fn) { return fn; },
    useLayoutEffect(fn) { effects.push(fn); },
  };
  const module = load('src/components/FechaLimiteField.tsx', {
    react,
    'react/jsx-runtime': { jsx, jsxs: jsx },
    'react-native': Object.assign(Object.fromEntries(['Modal', 'Pressable', 'ScrollView', 'Text', 'View'].map((name) => [name, name])), {
      Platform: { OS: platform }, Keyboard: { dismiss() {} },
    }),
    '@react-navigation/native': { useFocusEffect: (fn) => { cleanup = fn(); } },
    '@expo/vector-icons': { Ionicons: 'Icon' },
    '@react-native-community/datetimepicker': { __esModule: true, default: 'NativePicker', DateTimePickerAndroid: {
      open: (options) => dialogs.push(options), dismiss: () => { dismissals++; return Promise.resolve(true); },
    } },
    '../lib/fechaEntrada': fecha,
    '../lib/fechas': fechas,
    '../theme/colors': { colors: { primary: '#245B4A', text: '#34413A' } },
  });
  const host = { value: initial, disabled: false, dialogs, changes,
    render() {
      cursor = 0;
      host.tree = module.FechaLimiteField({ value: host.value, disabled: host.disabled,
        onChange: (value) => { changes.push(value); host.value = value; } });
      effects.splice(0).forEach((fn) => fn());
      return host;
    },
    find(predicate) {
      const walk = (node) => {
        if (!node || typeof node !== 'object') return;
        if (node.props && predicate(node)) return node;
        return Object.values(node).map(walk).find(Boolean);
      };
      return walk(host.tree);
    },
    press(label) { host.find((node) => node.props.accessibilityLabel === label).props.onPress(); },
    open() { host.find((node) => node.props.accessibilityHint === 'Abre el selector de fecha').props.onPress(); },
    blur() { cleanup(); },
    get dismissals() { return dismissals; },
  };
  return host.render();
}

test('Android: calendario, confirmar una vez, cancelar/dismiss conserva valor y sin límites inventados', () => {
  const h = field('android', '2026-12-31');
  h.open();
  const d = h.dialogs[0];
  assert.equal(d.display, 'calendar'); assert.equal(d.mode, 'date');
  assert.equal(d.value.getFullYear(), 2026); assert.equal(d.value.getMonth(), 11); assert.equal(d.value.getDate(), 31);
  assert.equal(d.minimumDate, undefined); assert.equal(d.maximumDate, undefined);
  d.onDismiss(); assert.deepEqual(h.changes, []);
  h.open();
  const d2 = h.dialogs[1];
  d2.onValueChange({}, new Date(2024, 1, 29, 0));
  d2.onValueChange({}, new Date(2025, 1, 1));
  assert.deepEqual(h.changes, ['2024-02-29']);
  assert.equal(fecha.entradaAIso(h.value), '2024-02-29T00:00:00.000Z');
  h.render(); h.press('Quitar fecha límite');
  assert.equal(h.value, ''); assert.equal(h.dialogs.length, 2);
});

test('Android: blur/desmontaje, nueva apertura y disabled descartan callbacks tardíos', () => {
  const h = field('android', '2026-12-31');
  h.open(); const old = h.dialogs[0];
  h.blur(); assert.equal(h.dismissals, 1);
  old.onValueChange({}, new Date(2027, 0, 1)); assert.deepEqual(h.changes, []);
  h.open(); old.onDismiss(); old.onValueChange({}, new Date(2027, 0, 1));
  h.disabled = true; h.render();
  h.dialogs[1].onValueChange({}, new Date(2027, 0, 1));
  assert.deepEqual(h.changes, []);
});

test('iOS: cambiar rueda solo modifica borrador; Cancelar/volver descarta, Aceptar confirma una vez', () => {
  const h = field('ios', '2026-12-31');
  h.open(); h.render();
  const picker = () => h.find((node) => node.type === 'NativePicker');
  picker().props.onValueChange({}, new Date(2027, 0, 3)); h.render();
  assert.deepEqual(h.changes, []);
  h.press('Cancelar fecha límite'); h.render();
  assert.equal(picker(), undefined); assert.equal(h.value, '2026-12-31');
  h.open(); h.render();
  assert.equal(picker().props.value.getDate(), 31);
  picker().props.onValueChange({}, new Date(2024, 1, 29)); h.render();
  const accept = h.find((node) => node.props.accessibilityLabel === 'Aceptar fecha límite').props.onPress;
  accept(); accept(); assert.deepEqual(h.changes, ['2024-02-29']);
  h.render(); h.open(); h.render(); h.find((node) => node.type === 'Modal').props.onRequestClose();
  assert.deepEqual(h.changes, ['2024-02-29']);
  h.render(); h.press('Quitar fecha límite'); assert.equal(h.value, '');
});

test('iOS: apertura vacía acepta día inicial; eventos de una apertura cancelada no afectan la siguiente', () => {
  const h = field('ios'); h.open(); h.render();
  const old = h.find((node) => node.type === 'NativePicker');
  h.press('Cancelar fecha límite'); h.render(); h.open(); h.render();
  const current = h.find((node) => node.type === 'NativePicker').props.value;
  old.props.onValueChange({}, new Date(2020, 0, 1)); h.render();
  h.press('Aceptar fecha límite');
  assert.equal(h.value, `${current.getFullYear()}-${String(current.getMonth() + 1).padStart(2, '0')}-${String(current.getDate()).padStart(2, '0')}`);
});

test('fecha local visible → helper UTC no desplaza día en husos extremos ni fronteras DST', () => {
  const previous = process.env.TZ;
  try {
    for (const tz of ['America/Guayaquil', 'America/New_York', 'Pacific/Kiritimati', 'Pacific/Pago_Pago']) {
      process.env.TZ = tz;
      for (const [year, month, day] of [[2026, 2, 8], [2026, 10, 1], [2024, 1, 29], [2026, 11, 31]]) {
        const h = field('android'); h.open();
        h.dialogs[0].onValueChange({}, new Date(year, month, day, 0));
        const expected = `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
        assert.equal(h.value, expected, tz);
        assert.equal(fecha.entradaAIso(h.value), `${expected}T00:00:00.000Z`, tz);
        h.render(); h.open();
        assert.equal(h.dialogs[1].value.getDate(), day, tz);
      }
    }
  } finally {
    if (previous === undefined) delete process.env.TZ; else process.env.TZ = previous;
  }
});

test('control no editable, bloqueado accesible y sin selector cuando disabled', () => {
  const h = field('android', '2026-12-31'); h.disabled = true; h.render();
  h.open(); assert.equal(h.dialogs.length, 0);
  h.press('Quitar fecha límite'); assert.deepEqual(h.changes, []);
  assert.equal(h.find((node) => node.type === 'TextInput'), undefined);
  assert.equal(h.find((node) => node.props.accessibilityHint).props.accessibilityState.disabled, true);
});

test('iOS: blur o bloqueo del formulario descartan borrador y confirmaciones tardías', () => {
  for (const reason of ['blur', 'disabled']) {
    const h = field('ios', '2026-12-31'); h.open(); h.render();
    h.find((node) => node.type === 'NativePicker').props.onValueChange({}, new Date(2027, 0, 1)); h.render();
    const confirm = h.find((node) => node.props.accessibilityLabel === 'Aceptar fecha límite').props.onPress;
    if (reason === 'blur') h.blur(); else { h.disabled = true; h.render(); }
    confirm(); assert.deepEqual(h.changes, []);
    h.disabled = false; h.render(); h.open(); h.render();
    const picker = h.find((node) => node.type === 'NativePicker');
    assert.equal(picker.props.value.getFullYear(), 2026);
    assert.equal(picker.props.value.getDate(), 31);
  }
});

test('evento con Date inválido nunca reemplaza la fecha anterior', () => {
  const android = field('android', '2026-12-31'); android.open();
  android.dialogs[0].onValueChange({}, new Date(NaN));
  assert.deepEqual(android.changes, []);
  const ios = field('ios', '2026-12-31'); ios.open(); ios.render();
  ios.find((node) => node.type === 'NativePicker').props.onValueChange({}, new Date(NaN)); ios.render();
  ios.press('Aceptar fecha límite'); assert.deepEqual(ios.changes, ['2026-12-31']);
});
