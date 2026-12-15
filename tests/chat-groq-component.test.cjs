// Hooks/elementos RN simulados, no renderer React ni dispositivo. Ejecuta handlers reales.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');

function fixture({ getFails = false } = {}) {
  let cursor = 0, effects = [], states = [], memos = [], pending = [], closed = false;
  const posts = [], gets = [], consentCalls = []; let fail = getFails, accepted = false;
  const context = { usuarioId: 'u', generation: 1, tokenVersion: 1, proyectoId: 'A' };
  const auth = { esSesionActual: () => !closed, capturarSesion: () => context, subscribeSesion: () => () => {} };
  class ApiRequestError extends Error { constructor(statusCode, message = 'safe') { super(message); this.statusCode = statusCode; } }
  class AsistenteRequestError extends ApiRequestError { constructor(tipo, statusCode) { super(statusCode); this.tipo = tipo; } }
  const api = { AVISO_GROQ_VERSION: 'groq-aviso-v1.0', AsistenteRequestError,
    obtenerConsentimientoAsistente: async () => { consentCalls.push('GET'); return { version: 'groq-aviso-v1.0', aceptado: accepted }; },
    aceptarConsentimientoAsistente: async () => { consentCalls.push('POST'); accepted = true; return { version: 'groq-aviso-v1.0', aceptado: accepted }; },
    retirarConsentimientoAsistente: async () => { consentCalls.push('DELETE'); accepted = false; return { version: 'groq-aviso-v1.0', aceptado: accepted }; } };
  const same = (a, b) => a && b && a.length === b.length && a.every((x, i) => x === b[i]);
  const react = {
    useState(initial) { const i = cursor++; if (!(i in states)) states[i] = typeof initial === 'function' ? initial() : initial;
      return [states[i], value => { states[i] = typeof value === 'function' ? value(states[i]) : value; }]; },
    useRef(initial) { const i = cursor++; if (!(i in states)) states[i] = { current: initial }; return states[i]; },
    useMemo(fn, deps) { const i = cursor++; if (!same(memos[i]?.deps, deps)) memos[i] = { value: fn(), deps }; return memos[i].value; },
    useEffect(setup, deps) { const i = cursor++; if (!same(effects[i]?.deps, deps)) pending.push(() => { effects[i]?.cleanup?.(); effects[i] = { setup, deps, cleanup: setup() }; }); },
    useSyncExternalStore: (_subscribe, snapshot) => snapshot(),
  };
  const modules = new Map();
  function load(file) {
    file = path.normalize(file); if (modules.has(file)) return modules.get(file);
    const exports = {};
    vm.runInNewContext(ts.transpileModule(fs.readFileSync(file, 'utf8'), { compilerOptions: {
      module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX,
    } }).outputText, { exports, Error, AbortController, setTimeout, clearTimeout, process: { env: {} }, require: name => {
      if (name === 'react') return react;
      if (name === 'react/jsx-runtime') return { jsx: (type, props) => ({ type, props }), jsxs: (type, props) => ({ type, props }) };
      if (name === 'react-native') return Object.fromEntries(['ActivityIndicator', 'Modal', 'Pressable', 'ScrollView', 'Text', 'TextInput', 'View'].map(k => [k, k]));
      if (name === 'react-native-safe-area-context') return { SafeAreaView: 'SafeAreaView' };
      if (name === 'expo-secure-store') return { getItemAsync: async () => null, setItemAsync: async () => {}, deleteItemAsync: async () => {} };
      if (name === 'expo-crypto') return { randomUUID: () => '00000000-0000-4000-8000-000000000000' };
      if (name.endsWith('/AuthContext')) return { useAuth: () => auth };
      if (name.endsWith('/api/asistente')) return api;
      if (name.endsWith('/api/client')) return { ApiRequestError };
      const base = path.join(path.dirname(file), name);
      return load(fs.existsSync(base + '.ts') ? base + '.ts' : base + '.tsx');
    } }); modules.set(file, exports); return exports;
  }
  let saved = null, serial = 0;
  const consumoUniversal = { consumidas: 3, limite: 10, saldo: 2, zona: 'UTC', inicio: '2026-12-08T00:00:00.000Z', refillEn: '2026-12-09T00:00:00.000Z', retryAfterSegundos: 0 };
  const store = { leer: async () => saved, leerCheckpoint: async () => null,
    guardar: async value => { saved = value; }, resolver: async () => { saved = null; }, confirmar: async () => { saved = null; } };
  const { ChatUniversalSubmission } = load('src/lib/ChatSubmission.ts');
  const controller = new ChatUniversalSubmission({ vigente: () => !closed, usuarioId: 'u', almacen: store,
    clave: () => `00000000-0000-4000-8000-${String(++serial).padStart(12, '0')}`,
    enviar: (key, body, signal) => new Promise((resolve, reject) => posts.push({ key, body, signal, resolve, reject })),
    historial: async () => { throw new Error('Sin historial sintético'); },
    consumo: async () => { gets.push({}); if (fail) throw Error('SECRET'); return { ...consumoUniversal }; } });
  void controller.iniciar(); void controller.actualizarConsumo();
  const { ChatComposer } = load('src/components/ChatComposer.tsx');
  const render = () => { cursor = 0; const tree = ChatComposer({ controller, vista: { tipo: 'PROYECTO', id: 'A' } }); const callbacks = pending; pending = []; callbacks.forEach(fn => fn()); return tree; };
  return { render, posts, gets, consentCalls, api, controller, logout: () => { closed = true; controller.dispose(); }, failGet: () => { fail = true; }, setUniversalConsumption: value => Object.assign(consumoUniversal, value),
    settle: () => new Promise(r => setImmediate(r)),
    cleanup: () => { effects.forEach(x => x.cleanup?.()); controller.dispose(); },
    strictReplay: () => { effects.forEach(x => x.cleanup?.()); effects.forEach(x => { x.cleanup = x.setup(); }); },
  };
}

test('integración universal real: consentimiento explícito y 202 recupera misma intención', async () => {
  const f = fixture(); await mount(f); draft(f, 'Pregunta sintética');
  let tree = await openNotice(f); accept(tree).props.onPress(); await f.settle();
  assert.deepEqual(f.consentCalls, ['GET', 'POST', 'GET']); assert.equal(f.posts.length, 0);
  tree = f.render(); send(tree).props.onPress(); send(tree).props.onPress(); await f.settle();
  assert.equal(f.posts.length, 1); const first = f.posts[0];
  assert.equal(first.body.vista.tipo, 'PROYECTO'); assert.equal(first.body.vista.id, 'A');
  first.resolve({ estado: 'EN_CURSO', reintentarConMismaClave: true }); await f.settle();
  tree = f.render(); assert.equal(send(tree).props.disabled, true);
  nodes(tree).find(n => n.type === 'Pressable' && text(n) === 'Reintentar la misma consulta').props.onPress(); await f.settle();
  assert.equal(f.posts.length, 2); assert.equal(f.posts[1].key, first.key); assert.deepEqual(f.posts[1].body, first.body);
  f.posts[1].resolve({ respuesta: 'Respuesta sintética', conversacionId: 'conversacion-sintetica', turno: 1,
    consultaCobrada: true, contextoEfectivo: { alcance: { tipo: 'PROYECTO' }, proyectos: [], completo: true, limiteProyectos: 20, instantaneasIndependientes: true, zonaHoraria: 'UTC' } });
  await f.settle(); assert.equal(f.controller.getSnapshot().mensajes[0].resultado.respuesta, 'Respuesta sintética');
  assert.equal(f.controller.getSnapshot().pendiente, false); f.cleanup();
});

test('integración universal real: cerrar sesión no aplica respuesta tardía', async () => {
  const f = fixture(); await mount(f); send(draft(f)).props.onPress(); await f.settle();
  const request = f.posts[0]; assert.ok(request); f.logout(); assert.equal(request.signal.aborted, true);
  request.resolve({ respuesta: 'No debe aparecer', conversacionId: 'id', turno: 1 }); await f.settle();
  assert.equal(f.controller.getSnapshot().mensajes.length, 0); f.cleanup();
});

test('integración universal real: 429 muestra espera del servidor sin diagnóstico inventado', async () => {
  const f = fixture(); await mount(f); send(draft(f)).props.onPress(); await f.settle();
  const error = new f.api.AsistenteRequestError('limite', 429); error.retryAfterSeconds = 75;
  f.posts[0].reject(error); await f.settle();
  assert.match(f.controller.getSnapshot().aviso, /75/);
  assert.doesNotMatch(f.controller.getSnapshot().aviso, /cuarentena|tokens agotados/i);
  assert.equal(f.controller.getSnapshot().pendiente, false); f.cleanup();
});

test('integración universal real: 503 incierto bloquea intención nueva y reintenta clave y payload originales', async () => {
  const f = fixture(); await mount(f); send(draft(f, 'Primera')).props.onPress(); await f.settle();
  const first = f.posts[0]; first.reject(new f.api.AsistenteRequestError('no_disponible', 503)); await f.settle();
  let tree = f.render(); assert.equal(send(tree).props.disabled, true); assert.equal(f.posts.length, 1);
  assert.match(f.controller.getSnapshot().aviso, /Puede haberse consumido cuota/);
  assert.doesNotMatch(f.controller.getSnapshot().aviso, /cuarentena|tokens agotados/i);
  nodes(tree).find(n => n.type === 'Pressable' && text(n) === 'Reintentar la misma consulta').props.onPress(); await f.settle();
  assert.equal(f.posts.length, 2); assert.equal(f.posts[1].key, first.key); assert.deepEqual(f.posts[1].body, first.body);
  f.posts[1].resolve({ respuesta: 'Recuperada', conversacionId: 'conversacion-test', turno: 1, consultaCobrada: true,
    contextoEfectivo: { alcance: { tipo: 'PROYECTO' }, proyectos: [], completo: true, limiteProyectos: 20, instantaneasIndependientes: true, zonaHoraria: 'UTC' } });
  await f.settle(); assert.equal(f.controller.getSnapshot().mensajes[0].resultado.respuesta, 'Recuperada'); f.cleanup();
});

test('integración universal real: consumo literal del servidor y fallo no deja lectura desactualizada', async () => {
  const f = fixture(); await mount(f); f.setUniversalConsumption({ consumidas: 4, limite: 10, saldo: 3, zona: 'America/Guayaquil' });
  await f.controller.actualizarConsumo(); let tree = f.render();
  assert.match(text(tree), /Consultas: 4 de 10\. Saldo: 3\. Zona: America\/Guayaquil\./);
  assert.doesNotMatch(text(tree), /Saldo: 6\./);
  f.failGet(); await f.controller.actualizarConsumo(); tree = f.render();
  assert.match(text(tree), /Consumo no disponible\./); assert.doesNotMatch(text(tree), /Consultas: 4 de 10/);
  assert.ok(find(tree, 'TextInput')); assert.equal(f.posts.length, 0); f.cleanup();
});

test('integración universal real: retirar consentimiento requiere confirmación y preserva el borrador', async () => {
  const f = fixture(); await mount(f); draft(f, 'Borrador privado sintético');
  nodes(f.render()).find(n => n.props?.accessibilityLabel === 'Configuración del asistente').props.onPress(); await f.settle();
  let tree = f.render(); nodes(tree).find(n => n.type === 'Pressable' && text(n) === 'Retirar consentimiento').props.onPress();
  tree = f.render(); const modal = modalAt(tree, 2); assert.equal(modal.props.visible, true);
  assert.match(text(modal), /solicitudes ya despachadas no se cancelan ni revierten/);
  const confirm = nodes(modal).find(n => n.type === 'Pressable' && text(n) === 'Confirmar retirada');
  confirm.props.onPress(); confirm.props.onPress(); await f.settle();
  assert.deepEqual(f.consentCalls, ['GET', 'DELETE', 'GET']); assert.equal(f.posts.length, 0);
  assert.equal(find(f.render(), 'TextInput').props.value, 'Borrador privado sintético'); f.cleanup();
});
function nodes(tree) { if (!tree || typeof tree !== 'object') return []; return Array.isArray(tree) ? tree.flatMap(nodes) : [tree, ...nodes(tree.props?.children)]; }
function text(tree) { if (typeof tree === 'string' || typeof tree === 'number') return String(tree); if (!tree || typeof tree !== 'object') return ''; return Array.isArray(tree) ? tree.map(text).join(' ') : text(tree.props?.children); }
const result = (respuesta, turno = 1) => ({ respuesta, conversacionId: '11111111-1111-4111-8111-111111111111', turno, consultaCobrada: true,
  contextoEfectivo: { alcance: { tipo: 'PROYECTO', id: 'A' }, proyectos: [], completo: true, limiteProyectos: 20, instantaneasIndependientes: true, zonaHoraria: 'UTC' } });
const find = (tree, type) => nodes(tree).find(n => n.type === type);
const send = tree => nodes(tree).find(n => n.props?.accessibilityLabel === 'Enviar consulta');
const accept = tree => nodes(tree).find(n => n.type === 'Pressable' && text(n) === 'Aceptar aviso');
const modalAt = (tree, index) => nodes(tree).filter(n => n.type === 'Modal')[index];
async function mount(f) { f.render(); await f.settle(); return f.render(); }
function draft(f, value = 'Mi pregunta autocontenida') { find(f.render(), 'TextInput').props.onChangeText(value); return f.render(); }
async function openNotice(f) {
  nodes(f.render()).find(n => n.props?.accessibilityLabel === 'Configuración del asistente').props.onPress();
  await f.settle();
  nodes(f.render()).find(n => n.type === 'Pressable' && text(n) === 'Leer aviso de privacidad').props.onPress();
  return f.render();
}

test('contador universal muestra literalmente consumo, saldo, zona y reposición sin inferir autorización', async () => {
  const f = fixture(); const tree = await mount(f), t = text(tree);
  assert.match(t, /Consultas: 3 de 10\. Saldo: 2\. Zona: UTC\./); assert.match(t, /Fin de ventana: 2026-12-09T00:00:00\.000Z/);
  assert.doesNotMatch(t, /Groq conectado|quedan 7|SECRET/); assert.equal(f.gets.length, 1);
  await f.settle(); assert.equal(f.gets.length, 1); assert.equal(f.posts.length, 0); f.cleanup();
});
test('GET fallido inicial muestra no disponible, no contador0 ficticio ni pérdida de editor', async () => {
  const f = fixture({ getFails: true }), tree = await mount(f);
  assert.match(text(tree), /Consumo no disponible/); assert.doesNotMatch(text(tree), /Consultas: 0 de/);
  assert.ok(find(tree, 'TextInput')); f.cleanup();
});
for (const status of [200, 202]) {
  test(`consulta local ${status}: DTO sin disponibilidad remota, sin consentimiento y con transporte exacto`, async () => {
    const f = fixture(); await mount(f); const snapshot = f.controller.getSnapshot().consumo;
    assert.deepEqual(Object.keys(snapshot).sort(), ['consumidas','inicio','limite','refillEn','retryAfterSegundos','saldo','zona']);
    const tree = draft(f, `Pregunta local ${status}`); assert.equal(send(tree).props.disabled, false);
    send(tree).props.onPress(); await f.settle(); assert.equal(modalAt(f.render(), 1).props.visible, false);
    assert.equal(f.posts.length, 1); assert.equal(f.posts[0].body.pregunta, `Pregunta local ${status}`);
    assert.equal(f.posts[0].body.vista.tipo, 'PROYECTO'); assert.equal(f.posts[0].body.vista.id, 'A');
    assert.match(f.posts[0].key, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    assert.deepEqual(f.consentCalls, []); f.posts[0].resolve(status === 200 ? result('Texto servidor') : { estado: 'EN_CURSO', reintentarConMismaClave: true }); await f.settle();
    if (status === 200) assert.equal(f.controller.getSnapshot().mensajes[0].resultado.respuesta, 'Texto servidor');
    else { assert.equal(f.controller.getSnapshot().pendiente, true); assert.equal(f.posts.length, 1); }
    assert.deepEqual(f.consentCalls, []); f.cleanup();
  });
}
test('saldo cero es literal y el servidor decide admisión con 429, sin restar en cliente', async () => {
  const f = fixture(); await mount(f); f.setUniversalConsumption({ consumidas: 10, saldo: 0 }); await f.controller.actualizarConsumo();
  const tree = draft(f); assert.match(text(tree), /Consultas: 10 de 10\. Saldo: 0/);
  assert.equal(send(tree).props.disabled, false); send(tree).props.onPress(); await f.settle();
  assert.equal(f.posts.length, 1); const error = new f.api.AsistenteRequestError('limite', 429); error.retryAfterSeconds = 75;
  f.posts[0].reject(error); await f.settle(); assert.match(f.controller.getSnapshot().aviso, /75 segundos/);
  assert.equal(f.controller.getSnapshot().consumo.saldo, 0); f.cleanup();
});
for (const motivo of ['CUARENTENA', 'RETRY_AFTER_REMOTO', 'RPM', 'TOKENS_USUARIO', 'TOKENS_GLOBAL', 'NUEVO_MOTIVO', '__proto__']) {
  test(`503 no expone ni interpreta contenido no confiable ${motivo}`, async () => {
    const f = fixture(); await mount(f); send(draft(f)).props.onPress(); await f.settle();
    const error = new f.api.AsistenteRequestError('no_disponible', 503); error.message = motivo;
    f.posts[0].reject(error); await f.settle(); const state = f.controller.getSnapshot();
    assert.equal(state.pendiente, true); assert.match(state.aviso, /Puede haberse consumido cuota/);
    assert.equal(state.aviso.includes(motivo), false); assert.equal(f.consentCalls.length, 0);
    assert.equal(send(f.render()).props.disabled, true); f.cleanup();
  });
}
test('consumo universal no atribuye al saldo semántica de admisión remota histórica', async () => {
  const f = fixture(), tree = await mount(f);
  assert.match(text(tree), /Saldo: 2/); assert.doesNotMatch(text(tree), /Saldo presupuestario de consultas|Groq conectado/);
  assert.equal(f.controller.getSnapshot().consumo.saldo, 2); assert.equal(f.posts.length, 0); f.cleanup();
});
test('cerrar aviso abierto explícitamente en Configuración conserva borrador sin POST', async () => {
  const f = fixture(); await mount(f); draft(f, '  conservar 😀  '); await openNotice(f);
  let tree;
  tree = f.render(); assert.equal(modalAt(tree, 1).props.visible, true); modalAt(tree, 1).props.onRequestClose();
  tree = f.render(); assert.equal(modalAt(tree, 1).props.visible, false); assert.equal(find(tree, 'TextInput').props.value, '  conservar 😀  ');
  tree = await openNotice(f); nodes(tree).find(n => n.type === 'Pressable' && text(n) === 'Cerrar aviso').props.onPress();
  assert.equal(f.posts.length, 0); assert.equal(find(f.render(), 'TextInput').props.value, '  conservar 😀  '); f.cleanup();
});
test('envío local: doble tap produce un POST sin aviso; spinner accesible', async () => {
  const f = fixture(); await mount(f); let tree = draft(f); send(tree).props.onPress(); send(tree).props.onPress(); await f.settle();
  tree = f.render(); const modal = modalAt(tree, 1);
  assert.equal(modal.props.visible, false); assert.ok(nodes(modal).some(n => n.type === 'ScrollView'));
  assert.match(text(modal), /No es anonimización garantizada/); assert.match(text(modal), /SamProject no inspeccionó la cuenta/);
  assert.equal(f.consentCalls.length, 0);
  assert.equal(f.posts.length, 1); assert.equal(send(tree).props.disabled, true);
  assert.equal(find(tree, 'ActivityIndicator').props.accessibilityLabel, 'Consulta en proceso');
  assert.equal(find(tree, 'TextInput').props.editable, false);
  f.posts[0].resolve(result('Respuesta literal parcial.')); await f.settle(); tree = f.render();
  assert.equal(find(tree, 'TextInput').props.value, '');
  assert.equal(f.gets.length, 2); assert.equal(f.controller.getSnapshot().mensajes[0].resultado.respuesta, 'Respuesta literal parcial.'); f.cleanup();
});
test('fallo GET tras éxito mantiene historial y lectura anterior marcada desactualizada', async () => {
  const f = fixture(); await mount(f); const tree = draft(f); send(tree).props.onPress(); await f.settle();
  f.failGet(); f.posts[0].resolve(result('No borrar esta respuesta.')); await f.settle();
  assert.match(text(f.render()), /Consumo no disponible/);
  assert.equal(f.controller.getSnapshot().mensajes[0].resultado.respuesta, 'No borrar esta respuesta.'); f.cleanup();
});
test('regreso a foreground con ChatScreen enfocada relee consumo y retira listener al salir', async () => {
  const f = fixture(); await mount(f); let callback, cleanup;
  const react = { useState: v => [v, () => {}], useCallback: fn => fn, useSyncExternalStore: (_s, get) => get() };
  const jsx = { jsx: (type, props) => ({ type, props }), jsxs: (type, props) => ({ type, props }) };
  const native = { ...Object.fromEntries(['Image','KeyboardAvoidingView','Pressable','Text','View'].map(k => [k,k])), Platform: { OS: 'android' },
    AppState: { currentState: 'active', addEventListener: (_event, cb) => { callback = cb; return { remove: () => { callback = null; } }; } } };
  const mocks = { react, 'react/jsx-runtime': jsx, 'react-native': native, 'react-native-safe-area-context': { SafeAreaView: 'SafeAreaView' },
    '@react-navigation/native': { useFocusEffect: fn => { cleanup = fn(); }, useNavigation: () => ({}), useRoute: () => ({ params: { vista: { tipo: 'INICIO' } } }) },
    '../auth/AuthContext': { useAuth: () => ({ esSesionActual: () => true }) }, '../lib/ChatHostContext': { useUniversalChat: () => ({ controller: f.controller, sello: { usuarioId: 'u', generation: 1 } }) },
    '../components/ChatComposer': { ChatComposer: () => null }, '../theme/colors': { colors: {} } };
  const exports = {}; vm.runInNewContext(ts.transpileModule(fs.readFileSync('src/screens/ChatScreen.tsx', 'utf8'), { compilerOptions: {
    module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX } }).outputText,
    { exports, require: name => name.endsWith('Logo.png') ? 0 : mocks[name] });
  const screen = exports.ChatScreen(), content = nodes(screen).find(n => typeof n.type === 'function'); content.type(content.props); await f.settle();
  assert.equal(f.gets.length, 2); callback('background'); callback('active'); await f.settle();
  assert.equal(f.gets.length, 3); assert.equal(f.posts.length, 0); assert.equal(f.consentCalls.length, 0);
  cleanup(); assert.equal(callback, null); f.cleanup();
});
test('StrictMode cleanup/setup crea coordinador nuevo; viejo handler no puede enviar', async () => {
  const f = fixture(); await mount(f); const staleSend = send(draft(f)).props.onPress;
  f.strictReplay(); staleSend(); await f.settle(); assert.equal(f.posts.length, 0);
  send(draft(f, 'Vigente')).props.onPress(); await f.settle(); assert.equal(f.posts.length, 1);
  assert.equal(f.posts[0].body.pregunta, 'Vigente'); f.posts[0].resolve(result('Vigente')); await f.settle(); f.cleanup();
});
test('desmontar durante aviso invalida handler y conserva cero POST', async () => {
  const f = fixture(); await mount(f); await openNotice(f); const staleAccept = accept(f.render()).props.onPress;
  f.cleanup(); staleAccept(); assert.equal(f.posts.length, 0);
});
test('retirada explícita se confirma y no vuelve a condicionar consultas locales', async () => {
  const f = fixture(); await mount(f); send(draft(f)).props.onPress(); await f.settle();
  f.posts[0].resolve(result('Primera')); await f.settle();
  send(draft(f, 'segunda')).props.onPress(); await f.settle();
  assert.equal(modalAt(f.render(), 1).props.visible, false); assert.equal(f.posts.length, 2);
  f.posts[1].resolve(result('Segunda', 2)); await f.settle();
  let tree = f.render(); nodes(tree).find(n => n.props?.accessibilityLabel === 'Configuración del asistente').props.onPress();
  await f.settle();
  tree = f.render(); assert.equal(modalAt(tree, 0).props.visible, true);
  nodes(tree).find(n => n.type === 'Pressable' && text(n) === 'Retirar consentimiento').props.onPress();
  tree = f.render(); const modal = modalAt(tree, 2); assert.equal(modal.props.visible, true);
  assert.match(text(modal), /solicitudes ya despachadas no se cancelan ni revierten/);
  const confirm = nodes(modal).find(n => n.type === 'Pressable' && text(n) === 'Confirmar retirada');
  confirm.props.onPress(); confirm.props.onPress(); await f.settle();
  assert.equal(f.consentCalls.filter(x => x === 'DELETE').length, 1);
  assert.equal(f.controller.getSnapshot().mensajes.length, 2);
  send(draft(f, 'tercera')).props.onPress(); await f.settle();
  assert.equal(modalAt(f.render(), 1).props.visible, false); assert.equal(f.posts.length, 3);
  assert.equal(f.consentCalls.filter(x => x === 'POST').length, 0);
  f.posts[2].resolve(result('Local tras retiro.', 3)); await f.settle(); f.cleanup();
});
test('configuración abre y cierra con back sin enviar ni consultar periódicamente', async () => {
  const f = fixture(); let tree = await mount(f); const reads = f.gets.length;
  nodes(tree).find(n => n.props?.accessibilityLabel === 'Configuración del asistente').props.onPress();
  tree = f.render(); assert.equal(modalAt(tree, 0).props.visible, true);
  modalAt(tree, 0).props.onRequestClose(); tree = f.render();
  assert.equal(modalAt(tree, 0).props.visible, false); assert.equal(f.gets.length, reads); assert.equal(f.posts.length, 0);
  await f.settle(); assert.equal(f.gets.length, reads); assert.deepEqual(f.consentCalls, ['GET']); f.cleanup();
});
test('Configuración mantiene aviso íntegro y aceptación explícita sin enviar ni reenviar una pregunta', async () => {
  const f = fixture(); await mount(f); draft(f, 'Borrador local');
  assert.equal(f.consentCalls.length, 0);
  const tree = await openNotice(f), modal = modalAt(tree, 1);
  assert.equal(modal.props.visible, true); assert.match(text(modal), /No es anonimización garantizada/);
  assert.match(text(modal), /groq-aviso-v1.0/);
  assert.deepEqual(f.consentCalls, ['GET']);
  accept(tree).props.onPress(); accept(tree).props.onPress(); await f.settle();
  assert.deepEqual(f.consentCalls, ['GET', 'POST', 'GET']);
  assert.equal(f.posts.length, 0); assert.equal(find(f.render(), 'TextInput').props.value, 'Borrador local');
  assert.equal(modalAt(f.render(), 1).props.visible, false);
  nodes(f.render()).find(n => n.props?.accessibilityLabel === 'Configuración del asistente').props.onPress();
  await f.settle(); assert.match(text(f.render()), /Consentimiento vigente aceptado/); f.cleanup();
});
test('403 universal no presupone consentimiento: retira datos y no acepta ni abre aviso remoto', async () => {
  const f = fixture(); await mount(f); send(draft(f)).props.onPress(); await f.settle();
  f.posts[0].reject(new f.api.AsistenteRequestError('sin_acceso', 403)); await f.settle();
  const tree = f.render();
  assert.match(f.controller.getSnapshot().aviso, /no está disponible o no tienes acceso/);
  assert.equal(modalAt(tree, 0).props.visible, false); assert.equal(modalAt(tree, 1).props.visible, false);
  assert.equal(f.consentCalls.length, 0); assert.equal(f.posts.length, 1); assert.equal(f.gets.length, 2);
  assert.equal(f.controller.getSnapshot().mensajes.length, 0); assert.equal(f.controller.getSnapshot().conversacionId, null);
  assert.equal(f.controller.getSnapshot().preparado, false); f.cleanup();
});

for (const [consumidas, saldo] of [[0,10],[1,9],[2,8],[3,7],[4,6],[5,5],[9,1],[10,0]]) {
  test(`snapshot universal ${consumidas}/10 saldo ${saldo} no acredita autorización ni causa remota`, async () => {
    const f = fixture(); await mount(f); f.setUniversalConsumption({ consumidas, saldo }); await f.controller.actualizarConsumo();
    const tree = draft(f); assert.match(text(tree), new RegExp(`Consultas: ${consumidas} de 10\\. Saldo: ${saldo}\\.`));
    assert.doesNotMatch(f.controller.getSnapshot().aviso, /cuarentena|tokens|egreso|admitid/i);
    assert.equal(send(tree).props.disabled, false); send(tree).props.onPress(); await f.settle();
    assert.equal(f.posts.length, 1); f.posts[0].resolve({ estado: 'EN_CURSO', reintentarConMismaClave: true }); await f.settle();
    assert.equal(f.controller.getSnapshot().pendiente, true); assert.equal(f.posts.length, 1); assert.equal(f.consentCalls.length, 0); f.cleanup();
  });
}
test('éxito y dos 503: misma clave, contador literal y sin atribuir causa al saldo', async () => {
  const f = fixture();
  await mount(f); send(draft(f)).props.onPress(); await f.settle();
  f.setUniversalConsumption({ consumidas: 1, saldo: 9 }); f.posts[0].resolve(result('Respuesta sintética.')); await f.settle();
  send(draft(f, 'Otra pregunta autocontenida')).props.onPress(); await f.settle(); const intent = f.posts[1];
  for (const index of [1, 2]) {
    assert.equal(modalAt(f.render(), 1).props.visible, false); f.setUniversalConsumption({ consumidas: 2, saldo: 8 });
    f.posts[index].reject(new f.api.AsistenteRequestError('no_disponible', 503)); await f.settle();
    assert.equal(f.posts[index].key, intent.key); assert.deepEqual(f.posts[index].body, intent.body);
    assert.match(f.controller.getSnapshot().aviso, /Puede haberse consumido cuota/);
    if (index === 1) { nodes(f.render()).find(n => n.type === 'Pressable' && text(n) === 'Reintentar la misma consulta').props.onPress(); await f.settle(); }
  }
  const tree = f.render(); assert.match(text(tree), /Consultas: 2 de 10\. Saldo: 8/);
  assert.equal(send(tree).props.disabled, true); assert.equal(f.posts.length, 3); assert.equal(f.gets.length, 4);
  assert.equal(f.consentCalls.filter(x => x === 'POST').length, 0);
  assert.equal(f.controller.getSnapshot().mensajes[0].resultado.respuesta, 'Respuesta sintética.');
  assert.doesNotMatch(f.controller.getSnapshot().aviso, /cuarentena|tokens agotados|límite diario/i); f.cleanup();
});
test('refresh tras rechazo cambia disponibilidad local; otro refresh permite enviar sin restas cliente', async () => {
  const f = fixture(); await mount(f);
  send(draft(f)).props.onPress(); await f.settle();
  f.setUniversalConsumption({ consumidas: 10, saldo: 0 });
  f.posts[0].reject(new f.api.AsistenteRequestError('limite', 429)); await f.settle();
  assert.match(text(f.render()), /Consultas: 10 de 10\. Saldo: 0/);
  f.setUniversalConsumption({ consumidas: 0, saldo: 10 });
  const refresh = nodes(f.render()).find(n => n.type === 'Pressable' && text(n) === 'Actualizar consumo');
  refresh.props.onPress(); await f.settle();
  assert.equal(send(draft(f)).props.disabled, false);
  assert.match(text(f.render()), /Consultas: 0 de 10\. Saldo: 10/);
  assert.equal(f.posts.length, 1); f.cleanup();
});
test('GET fallido no presenta una restricción anterior como diagnóstico vigente', async () => {
  const f = fixture(); await mount(f); f.setUniversalConsumption({ consumidas: 10, saldo: 0 }); await f.controller.actualizarConsumo();
  assert.match(text(f.render()), /Saldo: 0/);
  f.failGet(); await f.controller.actualizarConsumo(); const tree = draft(f);
  assert.equal(send(tree).props.disabled, false);
  assert.match(text(tree), /Consumo no disponible/); assert.doesNotMatch(text(tree), /Saldo: 0/);
  assert.doesNotMatch(text(tree), /se alcanzó el límite diario/);
  assert.equal(f.posts.length, 0); f.cleanup();
});

for (const status of [400, 403, 404, 429, 503]) {
  test(`consulta local ${status}: transporte recibe intención y error no inventa disponibilidad remota`, async () => {
    const f = fixture(); await mount(f); const consumo = f.controller.getSnapshot().consumo;
    assert.equal(Object.hasOwn(consumo, 'disponibilidad'), false); assert.equal(Object.hasOwn(consumo, 'proveedorActivo'), false);
    const tree = draft(f, `Pregunta ${status}`); assert.equal(send(tree).props.disabled, false); send(tree).props.onPress(); await f.settle();
    assert.equal(f.posts.length, 1); assert.equal(f.posts[0].body.pregunta, `Pregunta ${status}`);
    assert.equal(f.posts[0].body.vista.tipo, 'PROYECTO'); assert.equal(f.posts[0].body.vista.id, 'A');
    assert.match(f.posts[0].key, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    assert.equal(modalAt(f.render(), 1).props.visible, false); assert.deepEqual(f.consentCalls, []);
    const error = new f.api.AsistenteRequestError('sintetico', status); error.message = 'Respuesta sanitizada';
    f.posts[0].reject(error); await f.settle(); const state = f.controller.getSnapshot();
    assert.doesNotMatch(state.aviso, /Groq conectado|cuarentena|tokens agotados/i);
    if (status === 403 || status === 404) { assert.equal(state.preparado, false); assert.equal(state.mensajes.length, 0); }
    else if (status === 503) { assert.equal(state.pendiente, true); assert.match(state.aviso, /Puede haberse consumido cuota/); }
    else { assert.equal(state.pendiente, false); assert.match(state.aviso, /Respuesta sanitizada/); }
    assert.equal(f.posts.length, 1); assert.deepEqual(f.consentCalls, []); f.cleanup();
  });
}
test('consulta local con saldo cero respeta el rechazo servidor sin pedir consentimiento remoto', async () => {
  const f = fixture(); await mount(f); f.setUniversalConsumption({ consumidas: 10, saldo: 0 }); await f.controller.actualizarConsumo();
  const tree = draft(f); assert.match(text(tree), /Consultas: 10 de 10\. Saldo: 0/);
  send(tree).props.onPress(); await f.settle(); const error = new f.api.AsistenteRequestError('limite', 429);
  error.message = 'Límite de consultas del asistente alcanzado.'; f.posts[0].reject(error); await f.settle();
  assert.match(f.controller.getSnapshot().aviso, /Límite de consultas/); assert.equal(f.posts.length, 1); assert.deepEqual(f.consentCalls, []); f.cleanup();
});
for (const shared of [true, false]) {
  test(`POST429 universal ${shared ? 'cuota' : 'frecuencia'} conserva espera y causa sanitizada del servidor`, async () => {
    const f = fixture();
    await mount(f); send(draft(f)).props.onPress(); await f.settle();
    const error = new f.api.AsistenteRequestError('limite', 429);
    error.retryAfterSeconds = 75; error.message = shared ? 'Límite de consultas del asistente alcanzado.' : 'Demasiadas solicitudes. Espera antes de volver a intentarlo.';
    f.posts[0].reject(error); await f.settle();
    const tree = draft(f, 'Otra consulta explícita');
    assert.match(text(tree), /Espera indicada por el servidor: 75 segundos/);
    assert.match(f.controller.getSnapshot().aviso, shared ? /Límite de consultas del asistente/ : /Demasiadas solicitudes/);
    if (!shared) assert.doesNotMatch(f.controller.getSnapshot().aviso, /Límite de consultas/);
    assert.doesNotMatch(f.controller.getSnapshot().aviso, /cuarentena|tokens agotados/i);
    send(tree).props.onPress(); await f.settle();
    assert.equal(f.posts.length, 2); assert.notEqual(f.posts[1].key, f.posts[0].key);
    f.posts[1].resolve({ respuesta: 'Respuesta sintética.', conversacionId: '11111111-1111-4111-8111-111111111111', turno: 1,
      consultaCobrada: true, contextoEfectivo: { alcance: { tipo: 'PROYECTO', id: 'A' }, proyectos: [], completo: true, limiteProyectos: 20, instantaneasIndependientes: true, zonaHoraria: 'UTC' } });
    await f.settle(); assert.equal(f.controller.getSnapshot().mensajes[0].resultado.respuesta, 'Respuesta sintética.');
    assert.equal(f.gets.length, 3); f.cleanup();
  });
}
