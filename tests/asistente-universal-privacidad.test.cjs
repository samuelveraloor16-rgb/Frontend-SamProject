const test = require('node:test');
const assert = require('node:assert/strict');
const ts = require('typescript');
const fs = require('node:fs');
const vm = require('node:vm');
function setup({ deferAccept = false } = {}) {
  let cursor = 0, valid = true, pending = [], effects = [], states = [], calls = [], accepted = false;
  let finishAccept = () => {};
  const react = { useState(init) { const i = cursor++; if (!(i in states)) states[i] = init; return [states[i], value => { states[i] = value; }]; },
    useRef(init) { const i = cursor++; if (!(i in states)) states[i] = { current: init }; return states[i]; },
    useEffect(fn) { const i = cursor++; if (!effects[i]) pending.push(() => { effects[i] = fn(); }); }, useSyncExternalStore: (_sub, get) => get() };
  const api = { AVISO_GROQ_VERSION: 'v-test', obtenerConsentimientoAsistente: async () => { calls.push('GET'); return { aceptado: accepted }; },
    aceptarConsentimientoAsistente: async () => { calls.push('ACEPTAR'); if (deferAccept) await new Promise(resolve => { finishAccept = resolve; }); accepted = true; }, retirarConsentimientoAsistente: async () => { calls.push('RETIRAR'); accepted = false; } };
  const modules = { react, 'react/jsx-runtime': { jsx: (type, props) => ({ type, props }), jsxs: (type, props) => ({ type, props }) },
    'react-native': Object.fromEntries(['ActivityIndicator','Modal','Pressable','ScrollView','Text','TextInput','View'].map(x => [x, x])),
    'react-native-safe-area-context': { SafeAreaView: 'SafeAreaView' },
    '../auth/AuthContext': { useAuth: () => ({ capturarSesion: () => ({}), esSesionActual: () => valid }) }, '../api/asistente': api,
    '../lib/avisoGroq': { avisoGroq: ['párrafo íntegro sintético'] }, '../lib/ChatSubmission': { conPlazoAsistente: fn => fn() },
    '../theme/colors': { colors: { text: '#34413A', primary: '#245B4A', secondary: '#DCE9DF', background: '#F7F8F5' } } };
  const state = { preparado: true, pendiente: false, enviando: false, conflicto: false, limpieza: null, orientacionPendiente: false, aviso: '', consumo: null };
  const controller = { getSnapshot: () => state, subscribe: () => () => {}, preguntar: async () => { calls.push('CONSULTA'); return true; } };
  const exports = {}, source = fs.readFileSync('src/components/ChatComposer.tsx', 'utf8');
  vm.runInNewContext(ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX } }).outputText,
    { exports, require: name => { assert.ok(modules[name], name); return modules[name]; }, Promise });
  const render = () => { cursor = 0; const tree = exports.ChatComposer({ controller, vista: { tipo: 'INICIO' } }); const run = pending; pending = []; run.forEach(fn => fn()); return tree; };
  return { render, calls, finishAccept: () => finishAccept(), cleanup: () => effects.forEach(fn => fn?.()), logout: () => { valid = false; }, flush: () => new Promise(resolve => setImmediate(resolve)) };
}
function nodes(v) { if (!v || typeof v !== 'object') return []; if (Array.isArray(v)) return v.flatMap(nodes); return [v, ...nodes(v.props?.children)]; }
function text(v) { if (typeof v === 'string') return v; if (!v || typeof v !== 'object') return ''; if (Array.isArray(v)) return v.map(text).join(' '); return text(v.props?.children); }
function click(tree, label) { const n = nodes(tree).find(v => v.type === 'Pressable' && (v.props.accessibilityLabel === label || text(v) === label)); assert.ok(n, label); n.props.onPress(); return n.props.onPress; }
test('primera consulta local no lee ni acepta consentimiento remoto', async () => {
  const f = setup(); let tree = f.render();
  nodes(tree).find(v => v.type === 'TextInput').props.onChangeText('consulta local'); tree = f.render();
  click(tree, 'Enviar consulta'); await f.flush(); assert.deepEqual(f.calls, ['CONSULTA']); f.cleanup();
});
test('manejador de envío previo al logout o desmontaje no despacha consulta', async () => {
  for (const action of ['logout', 'cleanup']) {
    const f = setup(); const tree = f.render(); nodes(tree).find(v => v.type === 'TextInput').props.onChangeText('privada');
    const send = nodes(f.render()).find(v => v.props?.accessibilityLabel === 'Enviar consulta').props.onPress;
    f[action](); send(); await f.flush(); assert.deepEqual(f.calls, []);
  }
});
test('configuración distingue cuota zonificada y aviso remoto histórico sin alterar contenido', async () => {
  const f = setup(); click(f.render(), 'Configuración del asistente'); await f.flush(); let tree = f.render();
  assert.match(text(tree), /consultas locales no requieren consentimiento/i);
  assert.match(text(tree), /zona y la ventana fijadas por el servidor/i);
  click(tree, 'Leer aviso de privacidad'); tree = f.render();
  assert.match(text(tree), /Aviso remoto histórico/); assert.match(text(tree), /párrafo íntegro sintético/);
  assert.deepEqual(f.calls, ['GET']); f.cleanup();
});
test('aviso íntegro y aceptación explícita no envían consulta', async () => {
  const f = setup(); click(f.render(), 'Configuración del asistente'); await f.flush();
  click(f.render(), 'Leer aviso de privacidad'); const notice = f.render(); assert.match(text(notice), /párrafo íntegro sintético/);
  click(notice, 'Aceptar aviso'); await f.flush(); assert.deepEqual(f.calls, ['GET', 'ACEPTAR', 'GET']); f.cleanup();
});
test('cancelar aviso invalida manejador antiguo sin aceptar', async () => {
  const f = setup(); click(f.render(), 'Configuración del asistente'); await f.flush(); click(f.render(), 'Leer aviso de privacidad');
  const notice = f.render(), stale = nodes(notice).find(v => v.type === 'Pressable' && text(v) === 'Aceptar aviso').props.onPress;
  click(notice, 'Cerrar aviso'); stale(); await f.flush(); assert.deepEqual(f.calls, ['GET']); f.cleanup();
});
test('retirar requiere confirmación y no despacha consulta', async () => {
  const f = setup(); click(f.render(), 'Configuración del asistente'); await f.flush(); click(f.render(), 'Retirar consentimiento');
  click(f.render(), 'Confirmar retirada'); await f.flush(); assert.deepEqual(f.calls, ['GET', 'RETIRAR', 'GET']); f.cleanup();
});
test('logout o desmontaje impiden aceptar con manejador anterior', async () => {
  for (const action of ['logout', 'cleanup']) {
    const f = setup(); click(f.render(), 'Configuración del asistente'); await f.flush(); click(f.render(), 'Leer aviso de privacidad');
    const accept = nodes(f.render()).find(v => v.type === 'Pressable' && text(v) === 'Aceptar aviso').props.onPress;
    f[action](); accept(); await f.flush(); assert.deepEqual(f.calls, ['GET']);
  }
});
test('logout durante aceptación impide releer con otra sesión', async () => {
  const f = setup({ deferAccept: true }); click(f.render(), 'Configuración del asistente'); await f.flush(); click(f.render(), 'Leer aviso de privacidad');
  click(f.render(), 'Aceptar aviso'); await f.flush(); f.logout(); f.finishAccept(); await f.flush();
  assert.deepEqual(f.calls, ['GET', 'ACEPTAR']); f.cleanup();
});
