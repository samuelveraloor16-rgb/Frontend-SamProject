// Hooks/elementos RN simulados, no renderer React ni dispositivo. Ejecuta handlers reales.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');

function fixture({ provider = true, available = true, getFails = false, legacy = false, availability } = {}) {
  let cursor = 0, effects = [], states = [], memos = [], pending = [], focusCallback, closed = false;
  const posts = [], gets = [], consentCalls = [], queryOptions = [], records = new Map(); let fail = getFails, accepted = false;
  const context = { usuarioId: 'u', generation: 1, tokenVersion: 1, proyectoId: 'A' };
  const auth = { esSesionActual: () => !closed, capturarSesion: () => context, subscribeSesion: () => () => {} };
  const dto = { version: legacy ? 'local-freemium-v1' : 'groq-por-llamada-v2', diaUTC: '2026-12-08', refillEn: '2026-12-09T00:00:00.000Z',
    proveedorActivo: provider, invocacionDisponible: available, consultas: { consumidas: 3, limite: 10, saldoEfectivo: 2 },
    tokens: { cargadosOReservados: 5000, realesConfirmados: 1200, incertidumbre: true }, ...(availability ? { disponibilidad: availability } : {}) };
  class AsistenteRequestError extends Error { constructor(tipo, statusCode) { super('safe'); this.tipo = tipo; this.statusCode = statusCode; } }
  const api = { AVISO_GROQ_VERSION: 'groq-aviso-v1.0', AsistenteRequestError,
    obtenerConsumoAsistente: async () => { gets.push({}); if (fail) throw Error('SECRET'); return dto; },
    obtenerConsentimientoAsistente: async () => { consentCalls.push('GET'); return { version: 'groq-aviso-v1.0', aceptado: accepted }; },
    aceptarConsentimientoAsistente: async () => { consentCalls.push('POST'); accepted = true; return { version: 'groq-aviso-v1.0', aceptado: accepted }; },
    retirarConsentimientoAsistente: async () => { consentCalls.push('DELETE'); accepted = false; return { version: 'groq-aviso-v1.0', aceptado: accepted }; },
    consultarAsistenteGroq: (project, body) => new Promise((resolve, reject) => posts.push({ project, body, resolve, reject })) };
  const same = (a, b) => a && b && a.length === b.length && a.every((x, i) => x === b[i]);
  const react = {
    useState(initial) { const i = cursor++; if (!(i in states)) states[i] = typeof initial === 'function' ? initial() : initial;
      return [states[i], value => { states[i] = typeof value === 'function' ? value(states[i]) : value; }]; },
    useMemo(fn, deps) { const i = cursor++; if (!same(memos[i]?.deps, deps)) memos[i] = { value: fn(), deps }; return memos[i].value; },
    useEffect(setup, deps) { const i = cursor++; if (!same(effects[i]?.deps, deps)) pending.push(() => { effects[i]?.cleanup?.(); effects[i] = { setup, deps, cleanup: setup() }; }); },
    useSyncExternalStore: (_subscribe, snapshot) => snapshot(),
  };
  function record(options) {
    const key = JSON.stringify(options.queryKey);
    if (!records.has(key)) records.set(key, { data: undefined, isFetching: false, isError: false });
    return records.get(key);
  }
  async function fetchQuery(options) {
    const r = record(options); r.isFetching = true;
    try { r.data = await options.queryFn(); r.isError = false; return r.data; }
    catch (e) { r.isError = true; throw e; } finally { r.isFetching = false; }
  }
  const queryClient = { fetchQuery, cancelQueries: async () => {} };
  const onDenied = () => { closed = true; host.notificarRevocacion(); };
  const modules = new Map();
  function load(file) {
    file = path.normalize(file); if (modules.has(file)) return modules.get(file);
    const exports = {};
    vm.runInNewContext(ts.transpileModule(fs.readFileSync(file, 'utf8'), { compilerOptions: {
      module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX,
    } }).outputText, { exports, Error, AbortController, setTimeout, clearTimeout, require: name => {
      if (name === 'react') return react;
      if (name === 'react/jsx-runtime') return { jsx: (type, props) => ({ type, props }), jsxs: (type, props) => ({ type, props }) };
      if (name === 'react-native') return { ...Object.fromEntries(['ActivityIndicator', 'Modal', 'Pressable', 'ScrollView', 'Text', 'TextInput', 'View'].map(k => [k, k])),
        AppState: { addEventListener: (_event, callback) => { focusCallback = callback; return { remove: () => { focusCallback = null; } }; } } };
      if (name === 'react-native-safe-area-context') return { SafeAreaView: 'SafeAreaView' };
      if (name === '@tanstack/react-query') return { useQueryClient: () => queryClient, useQuery: options => {
        queryOptions.push(options); const key = JSON.stringify(options.queryKey), exists = records.has(key); const r = record(options);
        if (!exists) void fetchQuery(options).catch(() => {});
        return { ...r, refetch: () => fetchQuery(options).catch(() => {}) };
      } };
      if (name.endsWith('/AuthContext')) return { useAuth: () => auth };
      if (name.endsWith('/api/asistente')) return api;
      const base = path.join(path.dirname(file), name);
      return load(fs.existsSync(base + '.ts') ? base + '.ts' : base + '.tsx');
    } }); modules.set(file, exports); return exports;
  }
  const { ChatHost } = load('src/lib/ChatHost.ts'); const host = new ChatHost(auth);
  const ticket = host.abrirChat('A'); host.confirmarAcceso(ticket, context);
  const session = host.getSnapshot().session;
  const { ChatComposer } = load('src/components/ChatComposer.tsx');
  const render = () => { cursor = 0; const tree = ChatComposer({ host, context, session, onDenied }); const callbacks = pending; pending = []; callbacks.forEach(fn => fn()); return tree; };
  return { render, posts, gets, consentCalls, queryOptions, host, api, failGet: () => { fail = true; },
    setConsumption: value => Object.assign(dto, value),
    settle: () => new Promise(r => setImmediate(r)),
    refocus: () => focusCallback?.('active'),
    cleanup: () => effects.forEach(x => x.cleanup?.()),
    strictReplay: () => { effects.forEach(x => x.cleanup?.()); effects.forEach(x => { x.cleanup = x.setup(); }); },
  };
}
function nodes(tree) { if (!tree || typeof tree !== 'object') return []; return Array.isArray(tree) ? tree.flatMap(nodes) : [tree, ...nodes(tree.props?.children)]; }
function text(tree) { if (typeof tree === 'string' || typeof tree === 'number') return String(tree); if (!tree || typeof tree !== 'object') return ''; return Array.isArray(tree) ? tree.map(text).join(' ') : text(tree.props?.children); }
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

test('contador backend descriptivo sin resta: consumo3/10 y saldo2 de admisión inicial', async () => {
  const f = fixture(); const tree = await mount(f), t = text(tree);
  assert.match(t, /Consultas de hoy:  3  \/  10/); assert.match(t, /Saldo para admisiones iniciales :  2/);
  assert.match(t, /no comprueba la salud de Groq/); assert.doesNotMatch(t, /Groq conectado|quedan 7|SECRET/);
  assert.equal(f.queryOptions.at(-1).retry, false); assert.equal(f.queryOptions.at(-1).gcTime, 0);
  assert.deepEqual(Array.from(f.queryOptions.at(-1).queryKey), ['asistente-consumo', 'u', 1, 1, 'A', '1']); f.cleanup();
});
test('GET fallido inicial muestra no disponible, no contador0 ficticio ni pérdida de editor', async () => {
  const f = fixture({ getFails: true }), tree = await mount(f);
  assert.match(text(tree), /El consumo no está disponible/); assert.doesNotMatch(text(tree), /Consultas de hoy:/);
  assert.ok(find(tree, 'TextInput')); f.cleanup();
});
for (const options of [{ provider: false }, { available: false }]) {
  test('gate remoto no bloquea preguntas directas ni atribuye causa', async () => {
    const f = fixture(options); await mount(f); const tree = draft(f);
    assert.equal(send(tree).props.disabled, false); assert.doesNotMatch(text(tree), /Algunas consultas pueden no estar disponibles/);
    send(tree).props.onPress(); await f.settle(); assert.equal(modalAt(f.render(), 1).props.visible, false);
    assert.equal(f.posts.length, 1); assert.equal(f.consentCalls.length, 0);
    f.posts[0].resolve({ respuesta: 'Local sintética.' }); await f.settle(); f.cleanup();
  });
}
const availability = (local, motivos) => ({ alcance: 'ADMISION_NO_AUTORIZACION', local: { saldoConsultas: local ? 6 : 0, admisiblePorCuota: local }, remota: { admisible: false, motivos } });
test('cuota compartida agotada bloquea envío y permite actualizar el snapshot', async () => {
  const f = fixture({ available: false, availability: availability(false, ['CONSULTAS_DIARIAS']) }); await mount(f);
  const tree = draft(f); assert.equal(send(tree).props.disabled, true);
  assert.match(text(tree), /límite diario de consultas/); send(tree).props.onPress();
  assert.equal(f.posts.length, 0); f.cleanup();
});
for (const [motivo, esperado] of [['CUARENTENA', /espera de seguridad/], ['RETRY_AFTER_REMOTO', /espera indicada para el proveedor/], ['RPM', /límite temporal/], ['TOKENS_USUARIO', /Presupuesto de tokens/], ['TOKENS_GLOBAL', /Presupuesto compartido/], ['NUEVO_MOTIVO', /motivo no se reconoce/], ['__proto__', /motivo no se reconoce/]]) {
  test(`restricción remota ${motivo} no bloquea locales`, async () => {
    const f = fixture({ available: false, availability: availability(true, [motivo]) }); await mount(f);
    const tree = draft(f); assert.equal(send(tree).props.disabled, false); assert.match(text(tree), esperado);
    assert.doesNotMatch(text(tree), /Algunas consultas pueden no estar disponibles/);
    assert.match(text(tree), /última lectura/); f.cleanup();
  });
}
test('legacy cambia etiqueta sin atribuir semántica admisión v2', async () => {
  const f = fixture({ legacy: true }), tree = await mount(f); assert.match(text(tree), /Saldo presupuestario de consultas/); f.cleanup();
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
  f.posts[0].resolve({ respuesta: 'Respuesta literal parcial.' }); await f.settle(); tree = f.render();
  assert.equal(find(tree, 'TextInput').props.value, ''); assert.match(text(tree), /Respuesta disponible/);
  assert.equal(f.gets.length, 2); assert.equal(f.host.getSnapshot().messages[1].texto, 'Respuesta literal parcial.'); f.cleanup();
});
test('fallo GET tras éxito mantiene historial y lectura anterior marcada desactualizada', async () => {
  const f = fixture(); await mount(f); const tree = draft(f); send(tree).props.onPress(); await f.settle();
  f.failGet(); f.posts[0].resolve({ respuesta: 'No borrar esta respuesta.' }); await f.settle();
  assert.match(text(f.render()), /última lectura puede estar desactualizada/);
  assert.equal(f.host.getSnapshot().messages[1].texto, 'No borrar esta respuesta.'); f.cleanup();
});
test('regreso a foreground relee consumo sin inferencia ni consentimiento heredado', async () => {
  const f = fixture(); await mount(f); f.refocus(); await f.settle();
  assert.equal(f.gets.length, 2); assert.equal(f.posts.length, 0); assert.equal(f.consentCalls.length, 0); f.cleanup();
});
test('StrictMode cleanup/setup crea coordinador nuevo; viejo handler no puede enviar', async () => {
  const f = fixture(); await mount(f); const staleSend = send(draft(f)).props.onPress;
  f.strictReplay(); staleSend(); assert.equal(f.posts.length, 0);
  await f.settle(); send(draft(f)).props.onPress(); await f.settle(); assert.equal(f.posts.length, 1);
  f.posts[0].resolve({ respuesta: 'Vigente' }); await f.settle(); f.cleanup();
});
test('desmontar durante aviso invalida handler y conserva cero POST', async () => {
  const f = fixture(); await mount(f); await openNotice(f); const staleAccept = accept(f.render()).props.onPress;
  f.cleanup(); staleAccept(); assert.equal(f.posts.length, 0);
});
test('retirada explícita se confirma y no vuelve a condicionar consultas locales', async () => {
  const f = fixture(); await mount(f); send(draft(f)).props.onPress(); await f.settle();
  f.posts[0].resolve({ respuesta: 'Primera' }); await f.settle();
  send(draft(f, 'segunda')).props.onPress(); await f.settle();
  assert.equal(modalAt(f.render(), 1).props.visible, false); assert.equal(f.posts.length, 2);
  f.posts[1].resolve({ respuesta: 'Segunda' }); await f.settle();
  let tree = f.render(); nodes(tree).find(n => n.props?.accessibilityLabel === 'Configuración del asistente').props.onPress();
  await f.settle();
  tree = f.render(); assert.equal(modalAt(tree, 0).props.visible, true);
  nodes(tree).find(n => n.type === 'Pressable' && text(n) === 'Retirar consentimiento').props.onPress();
  tree = f.render(); const modal = modalAt(tree, 2); assert.equal(modal.props.visible, true);
  assert.match(text(modal), /solicitudes ya despachadas no se cancelan ni revierten/);
  const confirm = nodes(modal).find(n => n.type === 'Pressable' && text(n) === 'Confirmar retirada');
  confirm.props.onPress(); confirm.props.onPress(); await f.settle();
  assert.equal(f.consentCalls.filter(x => x === 'DELETE').length, 1);
  assert.equal(f.host.getSnapshot().messages.length, 4);
  send(draft(f, 'tercera')).props.onPress(); await f.settle();
  assert.equal(modalAt(f.render(), 1).props.visible, false); assert.equal(f.posts.length, 3);
  assert.equal(f.consentCalls.filter(x => x === 'POST').length, 0);
  f.posts[2].resolve({ respuesta: 'Local tras retiro.' }); await f.settle(); f.cleanup();
});
test('configuración abre y cierra con back sin enviar ni consultar periódicamente', async () => {
  const f = fixture(); let tree = await mount(f); const reads = f.gets.length;
  nodes(tree).find(n => n.props?.accessibilityLabel === 'Configuración del asistente').props.onPress();
  tree = f.render(); assert.equal(modalAt(tree, 0).props.visible, true);
  modalAt(tree, 0).props.onRequestClose(); tree = f.render();
  assert.equal(modalAt(tree, 0).props.visible, false); assert.equal(f.gets.length, reads); assert.equal(f.posts.length, 0);
  assert.equal(f.queryOptions.at(-1).refetchInterval, undefined); f.cleanup();
});
test('Configuración mantiene aviso íntegro y aceptación explícita sin enviar ni reenviar una pregunta', async () => {
  const f = fixture({ provider: false }); await mount(f); draft(f, 'Borrador local');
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
test('403 consentimiento remoto conserva proyecto y explica Configuración sin modal ni aceptación automática', async () => {
  const f = fixture(); await mount(f); send(draft(f)).props.onPress(); await f.settle();
  f.posts[0].reject(new f.api.AsistenteRequestError('consentimiento', 403)); await f.settle();
  const tree = f.render();
  assert.match(text(tree), /Para consultar al proveedor se requiere consentimiento vigente.*Configuración/);
  assert.equal(modalAt(tree, 0).props.visible, false); assert.equal(modalAt(tree, 1).props.visible, false);
  assert.equal(f.consentCalls.length, 0); assert.equal(f.posts.length, 1); assert.equal(f.gets.length, 2);
  assert.ok(f.host.getSnapshot().context); f.cleanup();
});

for (const motivo of ['EGRESO_DESACTIVADO', 'CONCURRENCIA', 'RESTRICCION_REMOTA_SIN_PLAZO',
  'CUARENTENA_O_RETRY_AFTER', 'RPD', 'TPM', 'TPD', 'ESTADO_ADMISION_NO_VERIFICABLE']) {
  test(`snapshot ${motivo}: cuota directa disponible no garantiza respuesta ni bloquea el editor`, async () => {
    const f = fixture({ available: false, availability: availability(true, [motivo]) });
    await mount(f); const tree = draft(f);
    assert.equal(send(tree).props.disabled, false);
    assert.match(text(tree), /no explican necesariamente un intento anterior/);
    assert.doesNotMatch(text(tree), /motivo no se reconoce/);
    assert.equal(f.posts.length, 0); f.cleanup();
  });
}
test('éxito y dos 503: contador literal 2/10, no cuenta intentos ni atribuye el fallo al saldo', async () => {
  const f = fixture({ available: false, availability: availability(true, ['CUARENTENA']) });
  await mount(f); send(draft(f)).props.onPress(); await f.settle();
  f.setConsumption({ consultas: { consumidas: 1, limite: 10, saldoEfectivo: 0 } });
  f.posts[0].resolve({ respuesta: 'Respuesta sintética.' }); await f.settle();
  for (const [index, consumidas] of [[1, 2], [2, 2]]) {
    send(draft(f, 'Otra pregunta autocontenida')).props.onPress(); await f.settle();
    assert.equal(modalAt(f.render(), 1).props.visible, false);
    f.setConsumption({ consultas: { consumidas, limite: 10, saldoEfectivo: 0 } });
    f.posts[index].reject(new f.api.AsistenteRequestError('no_disponible', 503)); await f.settle();
  }
  const tree = draft(f);
  assert.match(text(tree), /Consultas de hoy:  2  \/  10/);
  assert.equal(send(tree).props.disabled, false);
  assert.equal(f.posts.length, 3); assert.equal(f.gets.length, 4);
  assert.equal(f.consentCalls.filter(x => x === 'POST').length, 0);
  const messages = f.host.getSnapshot().messages;
  assert.equal(messages[1].texto, 'Respuesta sintética.');
  assert.match(messages[3].texto, /puede haber consumido cuota/);
  assert.match(messages[5].texto, /puede haber consumido cuota/);
  assert.doesNotMatch(messages[5].texto, /cuarentena|tokens agotados|límite diario/i); f.cleanup();
});
test('refresh tras rechazo cambia disponibilidad local; otro refresh permite enviar sin restas cliente', async () => {
  const f = fixture({ availability: availability(true, []) }); await mount(f);
  send(draft(f)).props.onPress(); await f.settle();
  f.setConsumption({ consultas: { consumidas: 10, limite: 10, saldoEfectivo: 0 },
    disponibilidad: availability(false, ['CONSULTAS_DIARIAS']) });
  f.posts[0].reject(new f.api.AsistenteRequestError('limite', 429)); await f.settle();
  assert.equal(send(draft(f)).props.disabled, true);
  f.setConsumption({ consultas: { consumidas: 0, limite: 10, saldoEfectivo: 0 },
    disponibilidad: availability(true, ['TOKENS_GLOBAL']) });
  const refresh = nodes(f.render()).find(n => n.props?.accessibilityLabel === 'Actualizar consumo');
  await refresh.props.onPress(); await f.settle();
  assert.equal(send(draft(f)).props.disabled, false);
  assert.match(text(f.render()), /Consultas de hoy:  0  \/  10/);
  assert.equal(f.posts.length, 1); f.cleanup();
});
test('GET fallido no presenta una restricción anterior como diagnóstico vigente', async () => {
  const f = fixture({ availability: availability(false, ['CONSULTAS_DIARIAS']) }); await mount(f);
  assert.equal(send(draft(f)).props.disabled, true);
  f.failGet(); f.refocus(); await f.settle(); const tree = draft(f);
  assert.equal(send(tree).props.disabled, false);
  assert.match(text(tree), /última lectura puede estar desactualizada/);
  assert.doesNotMatch(text(tree), /se alcanzó el límite diario/);
  assert.equal(f.posts.length, 0); f.cleanup();
});

for (const options of [
  { availability: { ...availability(true, []), remota: { admisible: true, motivos: [] } } },
  { provider: false, available: false, availability: availability(true, ['EGRESO_DESACTIVADO']) },
  { provider: false, available: false },
  { legacy: true, provider: false, available: false },
  { legacy: true, available: false },
]) {
  test('sin restricción local acreditada no muestra aviso permanente ni inventa autorización', async () => {
    const f = fixture(options); await mount(f); const tree = draft(f);
    assert.doesNotMatch(text(tree), /Algunas consultas pueden no estar disponibles|se alcanzó el límite diario/);
    assert.equal(send(tree).props.disabled, false);
    send(tree).props.onPress(); await f.settle();
    assert.equal(modalAt(f.render(), 1).props.visible, false);
    assert.equal(f.posts.length, 1); assert.equal(f.consentCalls.length, 0);
    f.posts[0].resolve({ respuesta: 'Local sin requisito remoto.' }); await f.settle(); f.cleanup();
  });
}
test('Groq OFF no oculta cuota local agotada ni el bloqueo de envío', async () => {
  const f = fixture({ provider: false, available: false,
    availability: availability(false, ['CONSULTAS_DIARIAS', 'EGRESO_DESACTIVADO']) });
  await mount(f); const tree = draft(f);
  assert.match(text(tree), /se alcanzó el límite diario/); assert.equal(send(tree).props.disabled, true);
  send(tree).props.onPress(); assert.equal(f.posts.length, 0); f.cleanup();
});
for (const shared of [true, false]) {
  test(`POST429 ${shared ? 'compartido' : 'ambiguo'} conserva espera visible sin diagnosticar cuota`, async () => {
    const f = fixture({ provider: false, available: false, availability: availability(true, ['EGRESO_DESACTIVADO']) });
    await mount(f); send(draft(f)).props.onPress(); await f.settle();
    const error = new f.api.AsistenteRequestError('limite', 429);
    error.retryAfterSeconds = 75; error.limiteCompartido = shared;
    f.posts[0].reject(error); await f.settle();
    const tree = draft(f, 'Otra consulta explícita');
    assert.match(text(tree), /Espera indicada por el servidor:  75/);
    assert.doesNotMatch(text(tree), /Algunas consultas pueden no estar disponibles|se alcanzó el límite diario/);
    send(tree).props.onPress(); await f.settle();
    assert.equal(f.posts.length, shared ? 1 : 2);
    if (!shared) { f.posts[1].resolve({ respuesta: 'Respuesta sintética.' }); await f.settle(); }
    assert.equal(f.gets.length, shared ? 2 : 3); f.cleanup();
  });
}
