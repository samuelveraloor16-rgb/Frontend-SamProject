const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');
const vm = require('node:vm');
function fixture(screen, activo = true) {
  const navigation = [];
  const nav = { navigate: (name, params) => navigation.push({ name, params }), goBack() {}, getParent() { return this; } };
  const espacio = { id: 'e1', nombre: 'Espacio', asistenteActivo: activo, esPersonal: true, miRol: 'ADMINISTRADOR', totalMiembros: 1 };
  const proyecto = { id: 'p1', nombre: 'Proyecto', espacioId: 'e1', archivado: false };
  const tarea = { id: 't1', proyectoId: 'p1', titulo: 'Tarea', etiquetas: [], subtareasDetalle: [], estado: 'PENDIENTE', prioridad: 'MEDIA' };
  const react = { useState: initial => [typeof initial === 'function' ? initial() : initial, () => {}], useRef: value => ({ current: value }), useEffect: () => {}, useMemo: fn => fn(), useCallback: fn => fn, useSyncExternalStore: (_s, get) => get() };
  const modules = { react, 'react/jsx-runtime': { jsx: (type, props) => ({ type, props }), jsxs: (type, props) => ({ type, props }) },
    'react-native': { ...Object.fromEntries(['ActivityIndicator','Image','Pressable','RefreshControl','ScrollView','Text','View','FlatList','KeyboardAvoidingView','Modal','TextInput'].map(x => [x, x])), Platform: { OS: 'android' }, AppState: { currentState: 'active', addEventListener: () => ({ remove() {} }) } },
    '@expo/vector-icons': { Ionicons: 'Ionicons' }, '@react-navigation/native': { useNavigation: () => nav, useRoute: () => ({ params: { espacioId: 'e1', proyectoId: 'p1', tareaId: 't1' } }), useFocusEffect: () => {} },
    '@tanstack/react-query': { useQuery: options => options.queryKey[0] === 'espacio' ? { isSuccess: true, isFetchedAfterMount: true, isFetching: false, data: espacio }
      : options.queryKey[0] === 'proyecto' ? { isSuccess: true, data: proyecto }
      : options.queryKey[0] === 'tarea' ? { isSuccess: true, data: tarea }
      : options.queryKey[0] === 'progreso' ? { isSuccess: true, data: { progreso: 50 } }
      : { data: { datos: [], meta: { total: 0 }, pages: [{ datos: [], meta: { total: 0 } }] }, isSuccess: true }, useQueryClient: () => ({}) },
    '../auth/AuthContext': { useAuth: () => ({ usuario: { id: 'u1', nombre: 'Nombre', email: 'synthetic@example.invalid' }, capturarSesion: () => ({ usuarioId: 'u1', generation: 1, tokenVersion: 1 }), esSesionActual: () => true }) },
    '../hooks/useEspacios': { useEspacios: () => ({ espacios: [], isSuccess: true, data: { pages: [{ datos: [], meta: { total: 0 } }] } }) },
    '../lib/useGuardaContexto': { useGuardaContexto: () => ({ capturar: () => () => true }) },
    '../lib/espacios': { puedeRenombrarEspacio: () => false }, '../lib/jerarquiaTareas': { organizarTareas: () => ({ grupos: [], sinPadreVisible: [] }) },
    '../lib/accionesProyecto': { crearGuardaEnvio: () => ({}), accesoDenegado: () => false, puedeEliminarProyecto: () => false },
    '../lib/comentariosLectura': { accesoComentariosDenegado: () => false }, '../api/tokenStorage': { getTokenVersion: () => 1 },
    '../lib/recurrenciaTarea': { prepararRecurrencia: () => ({ campos: {} }), frecuenciasTarea: {} },
    '../components/PrioridadBadge': { PRIORIDAD_ORDEN: [] }, 'react-native-safe-area-context': { SafeAreaView: 'SafeAreaView' },
    '../theme/colors': { colors: { primary: '#245B4A' } } };
  modules['@tanstack/react-query'].useMutation = () => ({});
  const generic = new Proxy(function Stub() {}, { get: () => () => null });
  const exports = {}, source = fs.readFileSync(`src/screens/${screen}.tsx`, 'utf8');
  vm.runInNewContext(ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX } }).outputText,
    { exports, require: name => modules[name] || generic, Object, Promise, Set });
  return { tree: exports[screen](screen === 'MiDiaScreen' ? { navigation: nav } : undefined), navigation };
}
function nodes(value) { if (!value || typeof value !== 'object') return []; if (Array.isArray(value)) return value.flatMap(nodes);
  return [value, ...nodes(value.props?.children), ...nodes(value.props?.ListHeaderComponent)]; }
test('Inicio ejecuta navegación real del botón con vista INICIO', () => {
  const f = fixture('HomeScreen'); const button = nodes(f.tree).find(n => n.props?.accessibilityLabel === 'Preguntar al asistente');
  assert.ok(button); button.props.onPress(); assert.equal(f.navigation[0].name, 'Chat'); assert.equal(f.navigation[0].params.vista.tipo, 'INICIO');
});
test('Mi día ejecuta botón contextual con sesión vigente', () => {
  const f = fixture('MiDiaScreen'); const zona = f.tree.type(f.tree.props); const action = nodes(zona).find(n => n.props?.titulo === 'Preguntar al asistente');
  assert.ok(action); const button = action.type(action.props); button.props.onPress(); assert.equal(f.navigation[0].params.vista.tipo, 'MI_DIA');
});
for (const active of [true, false]) test(`Proyecto flag ${active}: navega solo si activo`, () => {
  const f = fixture('ProyectoScreen', active); const button = nodes(f.tree).find(n => n.props?.accessibilityLabel === 'Preguntar sobre este proyecto');
  assert.equal(!!button, active); if (button) { button.props.onPress(); assert.equal(f.navigation[0].params.vista.tipo, 'PROYECTO'); assert.equal(f.navigation[0].params.vista.id, 'p1'); }
});
for (const active of [true, false]) test(`Tarea flag ${active}: navega solo si activo`, () => {
  const f = fixture('TareaDetalleScreen', active); const detail = f.tree.type(f.tree.props);
  const button = nodes(detail).find(n => n.props?.accessibilityLabel === 'Preguntar sobre esta tarea');
  assert.equal(!!button, active); if (button) { button.props.onPress(); assert.equal(f.navigation[0].params.vista.tipo, 'TAREA'); assert.equal(f.navigation[0].params.vista.id, 't1'); }
});
for (const active of [true, false]) test(`Espacio con flag ${active}: entrada contextual autorizada solo si activa`, () => {
  const f = fixture('EspacioScreen', active); const button = nodes(f.tree).find(n => n.props?.accessibilityLabel === 'Preguntar sobre este espacio');
  assert.equal(!!button, active);
  if (button) { button.props.onPress(); assert.equal(f.navigation[0].params.vista.tipo, 'ESPACIO'); assert.equal(f.navigation[0].params.vista.id, 'e1'); }
});

// UI -> navegación -> pantalla -> compositor -> controlador real; hooks RN simulados, no renderer nativo.
function chatFixture(vista) {
  const banks = new Map(), effects = new Map(); let bank, cursor = 0, focusStarted = false, saved = null, checkpoint = null, nextKey = 0;
  const history = [];
  const requests = []; let valid = true;
  const react = {
    useState(init) { const i = cursor++; if (!(i in bank)) bank[i] = typeof init === 'function' ? init() : init; const target = bank; return [target[i], v => { target[i] = typeof v === 'function' ? v(target[i]) : v; }]; },
    useRef(init) { const i = cursor++; if (!(i in bank)) bank[i] = { current: init }; return bank[i]; },
    useEffect(fn) { const key = bank; cursor++; if (!effects.has(key)) effects.set(key, fn()); },
    useCallback: fn => fn, useSyncExternalStore: (_sub, get) => get(),
  };
  function run(fn, props) { if (!banks.has(fn)) banks.set(fn, []); bank = banks.get(fn); cursor = 0; return fn(props); }
  class ApiRequestError extends Error { constructor(statusCode) { super('Error sintético'); this.statusCode = statusCode; } }
  class IntentStorageError extends Error {}
  const auth = { capturarSesion: () => ({ usuarioId: 'u1', generation: 1 }), esSesionActual: () => valid };
  const jsx = { jsx: (type, props) => ({ type, props }), jsxs: (type, props) => ({ type, props }) };
  const modules = { react, 'react/jsx-runtime': jsx,
    'react-native': { ...Object.fromEntries(['ActivityIndicator','Image','Pressable','ScrollView','Text','View','KeyboardAvoidingView','Modal','TextInput'].map(x => [x, x])), Platform: { OS: 'android' }, AppState: { currentState: 'active', addEventListener: () => ({ remove() {} }) } },
    'react-native-safe-area-context': { SafeAreaView: 'SafeAreaView' },
    '@react-navigation/native': { useNavigation: () => ({ goBack() {} }), useRoute: () => ({ params: { vista } }),
      useFocusEffect: fn => { if (!focusStarted) { focusStarted = true; fn(); } } },
    '../auth/AuthContext': { useAuth: () => auth }, '../api/client': { ApiRequestError }, './UniversalIntentStore': { IntentStorageError },
    '../api/asistente': { AVISO_GROQ_VERSION: 'test', obtenerConsentimientoAsistente: async () => ({ aceptado: false }) },
    '../lib/avisoGroq': { avisoGroq: [] }, '../theme/colors': { colors: { primary: '#245B4A', text: '#34413A', secondary: '#DCE9DF', background: '#F7F8F5' } } };
  const loaded = new Map();
  function load(file) {
    if (loaded.has(file)) return loaded.get(file); const exports = {};
    const src = fs.readFileSync(file, 'utf8');
    vm.runInNewContext(ts.transpileModule(src, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX } }).outputText,
      { exports, Error, AbortController, setTimeout, clearTimeout, require: name => {
        if (modules[name]) return modules[name];
        if (name === '../lib/ChatSubmission') return load('src/lib/ChatSubmission.ts');
        if (name === '../components/ChatComposer') return load('src/components/ChatComposer.tsx');
        if (name.endsWith('Logo.png')) return 0;
        throw Error(`Módulo no simulado: ${name}`);
      } }); loaded.set(file, exports); return exports;
  }
  const { ChatUniversalSubmission } = load('src/lib/ChatSubmission.ts');
  const store = { leer: async () => saved, leerCheckpoint: async () => checkpoint, guardar: async v => { saved = v; }, resolver: async () => { saved = null; }, confirmar: async (_u, _key, conversacionId, turno) => { checkpoint = { conversacionId, turno }; saved = null; } };
  const controller = new ChatUniversalSubmission({ vigente: () => valid, usuarioId: 'u1', almacen: store, clave: () => `00000000-0000-4000-8000-${String(++nextKey).padStart(12, '0')}`,
    enviar: (key, body, signal) => new Promise((resolve, reject) => requests.push({ key, body, signal, resolve: result => { if (!result.estado && result.conversacionId) history.push({ pregunta: body.pregunta, resultado: result }); resolve(result); }, reject })),
    historial: async id => ({ conversacionId: id, mensajes: [...history], meta: { tamanoPagina: 20, siguienteAntesDeTurno: null } }),
    consumo: async () => ({ limite: 10, consumidas: 4, saldo: 3, zona: 'UTC', inicio: '2026-12-15T00:00:00Z', refillEn: '2026-12-16T00:00:00Z', retryAfterSegundos: 0 }) });
  modules['../lib/ChatHostContext'] = { useUniversalChat: () => ({ controller, sello: { usuarioId: 'u1', generation: 1 } }) };
  const { ChatScreen } = load('src/screens/ChatScreen.tsx');
  function render() {
    const screen = run(ChatScreen); const contentElement = nodes(screen).find(n => typeof n.type === 'function');
    const content = run(contentElement.type, contentElement.props);
    if (typeof content.type !== 'function') return content;
    return run(content.type, content.props);
  }
  return { render, requests, controller, navigate: nextVista => { vista = nextVista; focusStarted = false; banks.clear(); effects.clear(); }, close: () => { valid = false; controller.dispose(); } };
}
const flush = () => new Promise(resolve => setImmediate(resolve));
function treeText(value) { if (typeof value === 'string' || typeof value === 'number') return String(value); if (!value || typeof value !== 'object') return ''; return Array.isArray(value) ? value.map(treeText).join(' ') : treeText(value.props?.children); }
for (const [screen, label, tipo] of [
  ['HomeScreen', 'Preguntar al asistente', 'INICIO'], ['MiDiaScreen', 'Preguntar al asistente', 'MI_DIA'],
  ['EspacioScreen', 'Preguntar sobre este espacio', 'ESPACIO'], ['ProyectoScreen', 'Preguntar sobre este proyecto', 'PROYECTO'],
  ['TareaDetalleScreen', 'Preguntar sobre esta tarea', 'TAREA'],
]) test(`integración ${tipo}: entrada navega y respuesta backend llega literal al chat`, async () => {
  const entry = fixture(screen); let root = entry.tree;
  if (screen === 'MiDiaScreen' || screen === 'TareaDetalleScreen') root = root.type(root.props);
  if (screen === 'MiDiaScreen') { const action = nodes(root).find(n => n.props?.titulo === label); root = action.type(action.props); }
  const button = nodes(root).find(n => n.props?.accessibilityLabel === label); assert.ok(button); button.props.onPress();
  assert.equal(entry.navigation[0].name, 'Chat'); const vista = entry.navigation[0].params.vista; assert.equal(vista.tipo, tipo);
  const f = chatFixture(vista); f.render(); await flush(); let tree = f.render();
  const input = nodes(tree).find(n => n.type === 'TextInput'); assert.ok(input); input.props.onChangeText('¿Avance?');
  tree = f.render(); nodes(tree).find(n => n.props?.accessibilityLabel === 'Enviar consulta').props.onPress(); await flush();
  assert.equal(f.requests.length, 1); assert.equal(JSON.stringify(f.requests[0].body.vista), JSON.stringify(vista));
  f.requests[0].resolve({ respuesta: 'Resultado canónico: 37,5 %', conversacionId: 'conversacion-test', turno: 1, consultaCobrada: true,
    contextoEfectivo: { alcance: { tipo }, proyectos: [], completo: true, limiteProyectos: 20, instantaneasIndependientes: true, zonaHoraria: 'UTC' } });
  await flush(); tree = f.render(); const shown = treeText(tree);
  assert.match(shown, /Resultado canónico: 37,5 %/); assert.match(shown, /Consultas: 4 de 10\. Saldo: 3\. Zona: UTC\./);
  f.close();
});
test('continuidad entre montajes conserva conversación del servidor y cambia solo vista e intención', async () => {
  const f = chatFixture({ tipo: 'INICIO' }); f.render(); await flush();
  let tree = f.render(); nodes(tree).find(n => n.type === 'TextInput').props.onChangeText('Primera');
  nodes(f.render()).find(n => n.props?.accessibilityLabel === 'Enviar consulta').props.onPress(); await flush();
  const result = { respuesta: 'Progreso 37,5 %', conversacionId: '11111111-1111-4111-8111-111111111111', turno: 1, consultaCobrada: true,
    contextoEfectivo: { alcance: { tipo: 'INICIO' }, proyectos: [], completo: true, limiteProyectos: 20, instantaneasIndependientes: true, zonaHoraria: 'UTC' } };
  f.requests[0].resolve(result); await flush();
  f.navigate({ tipo: 'TAREA', id: 't1' }); f.render(); await flush(); tree = f.render();
  assert.match(treeText(tree), /Progreso 37,5 %/);
  nodes(tree).find(n => n.type === 'TextInput').props.onChangeText('Segunda');
  nodes(f.render()).find(n => n.props?.accessibilityLabel === 'Enviar consulta').props.onPress(); await flush();
  assert.equal(f.requests[1].body.conversacionId, result.conversacionId); assert.equal(f.requests[1].body.turnoAnterior, 1);
  assert.equal(f.requests[1].body.vista.tipo, 'TAREA'); assert.notEqual(f.requests[1].key, f.requests[0].key);
  f.requests[1].resolve({ ...result, respuesta: 'Detalle literal', turno: 2 }); await flush();
  assert.match(treeText(f.render()), /Detalle literal/); f.close();
});
