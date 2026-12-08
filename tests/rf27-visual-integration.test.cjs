const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');

// Elementos RN y hooks simulados: NO renderer React/nativo ni navegación física.
function fixture() {
  let sello = { usuarioId: 'usuario', generation: 1, tokenVersion: 1 };
  const listeners = new Set();
  const auth = {
    capturarSesion: () => sello,
    esSesionActual: value => !!value && !!sello && value.usuarioId === sello.usuarioId
      && value.generation === sello.generation && value.tokenVersion === sello.tokenVersion,
    subscribeSesion: callback => { listeners.add(callback); return () => listeners.delete(callback); },
  };
  const calls = [], modules = new Map();
  const request = url => new Promise((resolve, reject) => calls.push({ url, resolve, reject }));
  let host, focused = true, project = 'A', state = [], callbacks = [], cursor = 0;
  let candidate, installed, cleanup;
  const depsEqual = (a, b) => a && b && a.length === b.length && a.every((v, i) => v === b[i]);
  const react = {
    useState(initial) {
      const index = cursor++;
      if (!(index in state)) state[index] = typeof initial === 'function' ? initial() : initial;
      return [state[index], value => { state[index] = typeof value === 'function' ? value(state[index]) : value; }];
    },
    useCallback(fn, deps) {
      const index = cursor++;
      if (!depsEqual(callbacks[index]?.deps, deps)) callbacks[index] = { fn, deps };
      return callbacks[index].fn;
    },
    useSyncExternalStore: (_subscribe, get) => get(),
  };
  const jsx = (type, props) => typeof type === 'function' ? type(props) : { type, props };
  const navigation = { goBack: () => { focused = false; } };
  const queryClient = { invalidateQueries: async () => {} };
  function load(file) {
    file = path.resolve(file);
    if (modules.has(file)) return modules.get(file);
    const out = {}; modules.set(file, out);
    const source = fs.readFileSync(file, 'utf8');
    vm.runInNewContext(ts.transpileModule(source, { compilerOptions: {
      module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX,
    } }).outputText, { exports: out, setTimeout: () => 1, clearTimeout: () => {}, require: name => {
      if (name === 'react') return react;
      if (name === 'react/jsx-runtime') return { jsx, jsxs: jsx, Fragment: 'Fragment' };
      if (name === 'react-native') return { ...Object.fromEntries(
         ['View', 'Text', 'Image', 'TextInput', 'Pressable', 'ScrollView', 'KeyboardAvoidingView'].map(x => [x, x])), Platform: { OS: 'android' }, StyleSheet: { create: x => x } };
       if (name.endsWith('/assets/Logo.png')) return 1;
       if (name === '@tanstack/react-query') return { useQueryClient: () => queryClient };
       // Límite de esta suite: pantalla/acceso. El compositor real se prueba en chat-groq-component.
       if (name.endsWith('/ChatComposer')) return { ChatComposer: props => ({ type: 'ChatComposer', props }) };
      if (name === 'react-native-safe-area-context') return { SafeAreaView: 'SafeAreaView' };
      if (name === '@react-navigation/native') return {
        useFocusEffect: fn => { candidate = fn; }, useIsFocused: () => focused,
        useNavigation: () => navigation, useRoute: () => ({ params: { proyectoId: project } }),
      };
      if (name.endsWith('/AuthContext')) return { useAuth: () => auth };
      if (name.endsWith('/ChatHostContext')) return { useChatHost: () => host };
      if (name.endsWith('/api/client')) return { request };
      if (name.endsWith('/api/proyectos')) return { obtenerProyecto: id => request(`/proyectos/${id}`) };
      const base = path.resolve(path.dirname(file), name);
      const target = ['.ts', '.tsx'].map(ext => base + ext).find(x => fs.existsSync(x));
      if (target) return load(target);
      throw Error(`Import no permitido ${name}`);
    } }, { filename: file });
    return out;
  }
  const { ChatHost } = load('src/lib/ChatHost.ts');
  host = new ChatHost(auth);
  const { ChatScreen } = load('src/screens/ChatScreen.tsx');
  function render() {
    cursor = 0;
    const tree = ChatScreen();
    if (!focused || candidate !== installed) {
      cleanup?.(); cleanup = undefined; installed = undefined;
      if (focused) { installed = candidate; cleanup = candidate(); }
    }
    return tree;
  }
  return { host, calls, load, render,
    async settle() { await new Promise(resolve => setImmediate(resolve)); },
    respond(index, data) { calls[index].resolve(data); },
    deny(index) { calls[index].reject(Error('sin acceso')); },
    project(value) { project = value; render(); },
    blur() { focused = false; render(); },
    focus() { focused = true; render(); },
    unmount() { cleanup?.(); cleanup = undefined; installed = undefined; },
    strictRemount() { cleanup?.(); installed = undefined; cleanup = undefined; render(); },
    logout() { sello = null; listeners.forEach(fn => fn()); },
    user() { sello = { usuarioId: 'otro', generation: 2, tokenVersion: 2 }; listeners.forEach(fn => fn()); },
  };
}
function nodes(tree) {
  if (!tree || typeof tree !== 'object') return [];
  return Array.isArray(tree) ? tree.flatMap(nodes) : [tree, ...nodes(tree.props?.children)];
}
function text(tree) {
  if (typeof tree === 'string') return tree;
  if (!tree || typeof tree !== 'object') return '';
  return Array.isArray(tree) ? tree.map(text).join(' ') : text(tree.props?.children);
}
async function confirm(f, start = 0, project = 'A') {
  f.respond(start, { id: project, espacioId: 'E' }); await f.settle();
  f.respond(start + 1, { id: 'E', asistenteActivo: true }); await f.settle();
  f.respond(start + 2, { id: project, espacioId: 'E', nombre: `Nombre autorizado ${project}` }); await f.settle();
  return f.render();
}
function hidden(tree) {
  assert.doesNotMatch(text(tree), /Nombre autorizado|Historial de esta sesión|Consulta|Secreto/);
  assert.equal(nodes(tree).some(n => n.type === 'TextInput'), false);
}

test('ruta tipada autenticada y acción explícita, sin apertura por foco del proyecto', () => {
  const nav = fs.readFileSync('src/navigation/AppNavigator.tsx', 'utf8');
  const project = fs.readFileSync('src/screens/ProyectoScreen.tsx', 'utf8');
  assert.match(nav, /<Stack.Screen name="Chat" component=\{ChatScreen\}/);
  assert.match(fs.readFileSync('src/navigation/types.ts', 'utf8'), /Chat: \{ proyectoId: string \}/);
  assert.match(project, /onPress=\{\(\) => navigation.navigate\('Chat', \{ proyectoId \}\)\}/);
  assert.match(project, /asistenteActivo === true/);
  assert.doesNotMatch(project, /abrirChat|useFocusEffect|confirmarAcceso/);
});
test('pending y proyecto leído sin espacio autorizado no exponen contexto', async () => {
  const f = fixture(); f.render(); hidden(f.render());
  assert.equal(f.calls[0].url, '/proyectos/A');
  f.respond(0, { id: 'A', espacioId: 'E', nombre: 'Secreto' }); await f.settle();
  hidden(f.render()); assert.equal(f.calls[1].url, '/espacios/E'); f.unmount();
});
for (const failure of ['denegado', 'deshabilitado', 'malformado', 'error-espacio']) {
  test(`${failure}: acceso cerrado sin compositor ni historial`, async () => {
    const f = fixture(); f.render();
    if (failure === 'denegado') f.deny(0);
    else if (failure === 'malformado') f.respond(0, { id: 'OTRO', espacioId: 'E' });
    else {
      f.respond(0, { id: 'A', espacioId: 'E' }); await f.settle();
      if (failure === 'error-espacio') f.deny(1);
      else f.respond(1, { id: 'E', asistenteActivo: false });
    }
    await f.settle(); const tree = f.render(); hidden(tree);
    assert.match(text(tree), /No se pudo verificar el acceso/);
    assert.equal(f.host.getSnapshot().context, null); f.unmount();
  });
}
test('confirmación real seguida de nombre fresco monta compositor del contexto vigente', async () => {
  const f = fixture(); f.render(); const tree = await confirm(f);
  assert.match(text(tree), /Nombre autorizado A/);
  assert.match(text(tree), /Escribe una pregunta sobre este proyecto/);
  const composer = nodes(tree).find(n => n.type === 'ChatComposer');
  assert.equal(composer.props.host, f.host);
  assert.equal(composer.props.context.proyectoId, 'A');
  assert.equal(composer.props.session, f.host.getSnapshot().session);
  assert.deepEqual(f.calls.map(c => c.url), ['/proyectos/A', '/espacios/E', '/proyectos/A']);
  assert.equal(f.host.getSnapshot().messages.length, 0); f.unmount();
});
test('fallo de nombre posterior a confirmación revoca antes de mostrar contenido', async () => {
  const f = fixture(); f.render();
  f.respond(0, { id: 'A', espacioId: 'E' }); await f.settle();
  f.respond(1, { id: 'E', asistenteActivo: true }); await f.settle();
  hidden(f.render()); f.deny(2); await f.settle(); hidden(f.render());
  assert.equal(f.host.getSnapshot().context, null); f.unmount();
});
for (const event of ['logout', 'user', 'revocacion', 'blur', 'unmount', 'volver', 'cerrar']) {
  test(`${event}: purga sincrónica y sin historial protegido retenido en pantalla`, async () => {
    const f = fixture(); f.render(); await confirm(f);
    // Inyección únicamente de prueba para acreditar lectura desde Host, nunca vía UI/transporte.
    const command = f.host.preguntar('Secreto'); f.host.error(command, 'conexion');
    assert.match(text(f.render()), /Secreto/); assert.match(text(f.render()), /Revisa tu conexión/);
    let notifications = 0; const unsubscribe = f.host.subscribe(() => { notifications++; });
    if (event === 'revocacion') f.host.notificarRevocacion();
    else if (event === 'volver' || event === 'cerrar') {
      const label = event === 'volver' ? 'Volver' : 'Cerrar conversación';
      nodes(f.render()).find(n => n.props?.accessibilityLabel === label).props.onPress();
    } else f[event]();
    assert.equal(f.host.getSnapshot().context, null);
    assert.equal(f.host.getSnapshot().messages.length, 0);
    assert.ok(notifications > 0); unsubscribe();
    if (event !== 'unmount') hidden(f.render());
    assert.equal(f.calls.length, 3); f.unmount();
  });
}
test('A-B-A y rechazo tardío de T1 no limpian T2 confirmado', async () => {
  const f = fixture(); f.render(); f.project('B'); f.project('A');
  assert.deepEqual(f.calls.map(c => c.url), ['/proyectos/A', '/proyectos/B', '/proyectos/A']);
  await confirm(f, 2); // nuevas llamadas 3 espacio y 4 nombre
  f.deny(0); f.deny(1); await f.settle();
  assert.match(text(f.render()), /Nombre autorizado A/);
  assert.equal(f.host.getSnapshot().context.proyectoId, 'A'); f.unmount();
});
test('StrictMode setup/cleanup/setup conserva Host vivo y descarta éxito anterior', async () => {
  const f = fixture(); f.render(); f.strictRemount();
  f.respond(0, { id: 'A', espacioId: 'E', nombre: 'Secreto' }); await f.settle(); hidden(f.render());
  await confirm(f, 1); assert.match(text(f.render()), /Nombre autorizado A/); f.unmount();
});
test('close durante pendiente y reapertura no restauran ni admiten callback antiguo', async () => {
  const f = fixture(); f.render(); f.blur(); f.focus();
  await confirm(f, 1);
  f.respond(0, { id: 'A', espacioId: 'E', nombre: 'Secreto' }); await f.settle();
  assert.match(text(f.render()), /Nombre autorizado A/);
  assert.equal(f.host.getSnapshot().messages.length, 0); f.unmount();
});
test('preview mantiene muestras ficticias aisladas con compositor compartido no operativo', () => {
  const f = fixture();
  const { ChatVisualPreview } = f.load('src/preview/rf27/ChatVisualPreview.tsx');
  const tree = ChatVisualPreview({ scenario: 'mensajes' });
  assert.match(text(tree), /Vista previa — sin conexión/); assert.match(text(tree), /Jardín de papel/);
  assert.equal(nodes(tree).find(n => n.type === 'TextInput').props.editable, false);
  assert.equal(f.calls.length, 0);
});
test('router instalado: solo la acción explícita extraída abre Chat con proyectoId y permite volver', async () => {
  const { StackRouter, CommonActions } = await import('@react-navigation/routers');
  const router = StackRouter({ initialRouteName: 'Proyecto' });
  const options = { routeNames: ['Proyecto', 'Chat'], routeParamList: {}, routeGetIdList: {} };
  let state = router.getInitialState(options);
  assert.equal(state.routes[state.index].name, 'Proyecto');
  const source = fs.readFileSync('src/screens/ProyectoScreen.tsx', 'utf8');
  const expression = source.match(/onPress=\{\(\) => (navigation\.navigate\('Chat', \{ proyectoId \}\))\}/)[1];
  const action = vm.runInNewContext(`() => ${expression}`, { proyectoId: 'A', navigation: {
    navigate(name, params) { state = router.getStateForAction(state, CommonActions.navigate(name, params), options); },
  } });
  assert.equal(state.routes.length, 1); action();
  assert.equal(state.routes[state.index].name, 'Chat'); assert.equal(state.routes[state.index].params.proyectoId, 'A');
  state = router.getStateForAction(state, CommonActions.goBack(), options);
  assert.equal(state.routes[state.index].name, 'Proyecto');
});
test('superficie productiva sin pregunta, submit, historial enviado, persistencia o proveedor', () => {
  for (const file of ['src/screens/ChatScreen.tsx', 'src/components/ChatDisabledComposer.tsx']) {
    const source = fs.readFileSync(file, 'utf8');
    assert.doesNotMatch(source, /\.preguntar\(|onSubmit|onChangeText|fetch\(|AsyncStorage|SecureStore|console\.|\/asistente|apiKey|JSON\.stringify/);
  }
});
test('nombrado tardío T1 fallido no invalida ni muestra metadatos en T2', async () => {
  const f = fixture(); f.render();
  f.respond(0, { id: 'A', espacioId: 'E' }); await f.settle();
  f.respond(1, { id: 'E', asistenteActivo: true }); await f.settle();
  f.project('B'); hidden(f.render());
  await confirm(f, 3, 'B'); f.deny(2); await f.settle();
  assert.match(text(f.render()), /Nombre autorizado B/);
  assert.doesNotMatch(text(f.render()), /Nombre autorizado A/); f.unmount();
});
test('respuesta T1 tras cierre/reapertura es invisible y no retira historial T2', async () => {
  const f = fixture(); f.render(); await confirm(f);
  const old = f.host.preguntar('Turno anterior');
  f.blur(); f.focus(); await confirm(f, 3);
  const current = f.host.preguntar('Turno actual'); f.host.respuesta(current, 'Respuesta actual');
  assert.equal(f.host.respuesta(old, 'Respuesta obsoleta'), false);
  const copy = text(f.render()); assert.match(copy, /Respuesta actual/);
  assert.doesNotMatch(copy, /Turno anterior|Respuesta obsoleta/); f.unmount();
});
for (const status of [403, 404]) {
  test(`POST ${status} notificado por compositor retira historial y presenta error seguro`, async () => {
    const f = fixture(); f.render(); await confirm(f);
    const command = f.host.preguntar('Contenido protegido'); f.host.respuesta(command, 'Respuesta protegida');
    nodes(f.render()).find(n => n.type === 'ChatComposer').props.onDenied(status);
    const tree = f.render(); hidden(tree); assert.equal(f.host.getSnapshot().messages.length, 0);
    assert.match(text(tree), status === 403 ? /desactivado o no tienes permisos/ : /proyecto no está disponible/);
    assert.doesNotMatch(text(tree), /Contenido protegido|Respuesta protegida/); f.unmount();
  });
}
