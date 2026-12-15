const test = require('node:test');
const assert = require('node:assert/strict');
const ts = require('typescript');
const fs = require('node:fs');
const vm = require('node:vm');
function render(state) {
  const actions = [];
  const controller = { getSnapshot: () => state, subscribe: () => () => {}, actualizarConsumo: () => actions.push('consumo'),
    preguntar: async () => { actions.push('preguntar'); return true; }, reintentar: () => actions.push('reintentar'),
    iniciar: () => actions.push('iniciar'), limpiarReferencia: () => actions.push('limpiar'), recuperarHistorial: () => actions.push('historial'),
    confirmarResincronizacion: () => actions.push('resync'), reconocerOrientacion: () => actions.push('orientacion') };
  const modules = { react: { useState: value => [value, () => {}], useSyncExternalStore: (_s, get) => get(), useRef: value => ({ current: value }), useEffect: () => {} },
    'react/jsx-runtime': { jsx: (type, props) => ({ type, props }), jsxs: (type, props) => ({ type, props }) },
    'react-native': Object.fromEntries(['ActivityIndicator','Modal','Pressable','ScrollView','Text','TextInput','View'].map(x => [x, x])),
    'react-native-safe-area-context': { SafeAreaView: 'SafeAreaView' },
    '../auth/AuthContext': { useAuth: () => ({ capturarSesion: () => ({}), esSesionActual: () => true }) },
    '../api/asistente': { AVISO_GROQ_VERSION: 'test', obtenerConsentimientoAsistente: async () => ({ aceptado: false }), aceptarConsentimientoAsistente: async () => ({}), retirarConsentimientoAsistente: async () => ({}) },
    '../lib/avisoGroq': { avisoGroq: [] }, '../lib/ChatSubmission': { conPlazoAsistente: fn => fn() },
    '../theme/colors': { colors: { text: '#34413A', primary: '#245B4A', secondary: '#DCE9DF', background: '#F7F8F5' } } };
  const exports = {}, source = fs.readFileSync('src/components/ChatComposer.tsx', 'utf8');
  vm.runInNewContext(ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX } }).outputText,
    { exports, require: name => { assert.ok(modules[name], name); return modules[name]; }, Promise });
  return { tree: exports.ChatComposer({ controller, vista: { tipo: 'INICIO' } }), actions };
}
function nodes(value) { if (!value || typeof value !== 'object') return []; if (Array.isArray(value)) return value.flatMap(nodes); return [value, ...nodes(value.props?.children)]; }
function text(value) { if (typeof value === 'string' || typeof value === 'number') return String(value); if (!value || typeof value !== 'object') return ''; if (Array.isArray(value)) return value.map(text).join(' '); return text(value.props?.children); }
const base = { preparado: true, pendiente: false, enviando: false, conflicto: false, limpieza: null, orientacionPendiente: false, aviso: '', consumo: null };
test('presenta literalmente saldo del servidor y habilita lectura de consumo', () => {
  const f = render({ ...base, consumo: { consumidas: 3, limite: 10, saldo: 2, zona: 'UTC' } });
  assert.match(text(f.tree), /3.*10.*2.*UTC/); assert.doesNotMatch(text(f.tree), /saldo.*7/i);
  nodes(f.tree).find(n => n.type === 'Pressable' && text(n) === 'Actualizar consumo').props.onPress(); assert.deepEqual(f.actions, ['consumo']);
});
test('intención incierta bloquea envío y ofrece solo reintento explícito', () => {
  const f = render({ ...base, pendiente: true });
  const send = nodes(f.tree).find(n => n.props?.accessibilityLabel === 'Enviar consulta'); assert.equal(send.props.disabled, true);
  nodes(f.tree).find(n => n.type === 'Pressable' && text(n) === 'Reintentar la misma consulta').props.onPress(); assert.deepEqual(f.actions, ['reintentar']);
});
test('409 ofrece lectura y confirmación sin reenvío automático', () => {
  const f = render({ ...base, conflicto: true, pendiente: true });
  nodes(f.tree).find(n => n.type === 'Pressable' && text(n) === 'Consultar historial').props.onPress();
  assert.deepEqual(f.actions, ['historial']); assert.doesNotMatch(text(f.tree), /Reintentar la misma consulta/);
});
