const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), vm = require('node:vm'), ts = require('typescript');
function load(file, deps = {}) {
  const exports = {}; vm.runInNewContext(ts.transpileModule(fs.readFileSync(`src/${file}`, 'utf8'), { compilerOptions: {
    module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, jsx: ts.JsxEmit.ReactJSX,
  } }).outputText, { exports, URL, URLSearchParams, AbortController, setTimeout, clearTimeout, require: x => { assert.ok(x in deps, x); return deps[x]; } }); return exports;
}
const client = load('api/client.ts', { './config': { API_BASE_URL: 'https://fixture.invalid' }, './tokenStorage': {} });
const mentions = load('lib/menciones.ts'), editor = load('lib/editorMencionesVisible.ts', { './menciones': mentions });
const plain = x => JSON.parse(JSON.stringify(x));
test('errores: UUID/JSON/stack/credencial/URL/DTO inglés no aparecen; no se altera el error original', () => {
  for (const detail of ['Usuario 12345678-abcd-abcd-abcd-123456789abc', '{"statusCode":403}', 'Bearer fixture-secret', 'https://private.invalid/api/v1', 'email must be an email', 'Prisma P2002 SELECT usuario']) {
    const err = new client.ApiRequestError(400, 'BadRequest', [detail]);
    assert.equal(client.mensajeDeError(err), 'Revisa los datos e inténtalo de nuevo.'); assert.equal(err.mensajes[0], detail);
  }
});
test('errores de negocio útiles, sesión/permisos, red y cuota conservan mensajes comprensibles', () => {
  const business = 'No puedes completar una tarea con subtareas pendientes.';
  assert.equal(client.mensajeDeError(new client.ApiRequestError(400, 'Error', [business])), business);
  assert.match(client.mensajeDeError(new client.ApiRequestError(403, 'Error', ['statusCode 403'])), /permiso/);
  assert.match(client.mensajeDeError(new client.ApiRequestError(401, 'Error', ['Bearer secreto'])), /sesión/);
  assert.match(client.mensajeDeError(new client.ApiRequestError(429, 'Error', ['privado'])), /Demasiados/);
  assert.equal(client.mensajeDeError(new Error('private'), 'Reintenta la consulta.'), 'Reintenta la consulta.');
});
test('mención renderiza nombres pero conserva canónico y homónimos por posición, no por nombre', () => {
  const names = new Map([['qa_1', 'Ana'], ['qa_2', 'Ana']]), wire = 'Hola @[qa_1] y @[qa_2] 😀';
  const view = editor.vistaEditorMenciones(wire, names); assert.equal(view.visible, 'Hola @Ana y @Ana 😀');
  assert.equal(editor.editarMencionesVisibles(wire, names, view.visible + '!'), wire + '!');
  const second = view.visible.lastIndexOf('@Ana');
  assert.equal(editor.posicionCanonica(view, second), wire.indexOf('@[qa_2]'));
  assert.equal(editor.posicionVisible(view, wire.indexOf(' 😀')), view.visible.indexOf(' 😀'));
});
test('editar dentro de una mención la convierte a texto sin seleccionar una identidad distinta', () => {
  const wire = 'Hola @[qa_1] fin', names = new Map([['qa_1', 'Ana']]);
  assert.equal(editor.editarMencionesVisibles(wire, names, 'Hola @Aña fin'), 'Hola @Aña fin');
  assert.equal(editor.editarMencionesVisibles(wire, names, 'Hola  fin'), 'Hola  fin');
  assert.equal(editor.editarMencionesVisibles(wire, names, 'Inicio Hola @Ana fin'), 'Inicio Hola @[qa_1] fin');
});
test('mención desconocida no revela identificador y no modifica payload al mostrarla', () => {
  const wire = '@[12345678-abcd-abcd-abcd-123456789abc]'; const view = editor.vistaEditorMenciones(wire, new Map());
  assert.equal(view.visible, '@Persona'); assert.equal(editor.editarMencionesVisibles(wire, new Map(), view.visible), wire);
});
test('inventario dirigido: Perfil no muestra identificadores y selector/push ya no los presentan', () => {
  const push = fs.readFileSync('src/components/PushControls.tsx', 'utf8'), draft = fs.readFileSync('src/components/ComentarioBorrador.tsx', 'utf8');
  assert.doesNotMatch(push, /\{d\.id\}<\/Text>/); assert.match(push, /push\.revoke\(d\.id\)/);
  assert.doesNotMatch(draft, /identificador \$\{persona\.id\}|\{persona\.id\}<\/Text>/);
  assert.match(draft, /value=\{vista\.visible\}/); assert.match(draft, /publicacion\.publicar\(texto\)/);
  const profile = fs.readFileSync('src/screens/PerfilScreen.tsx', 'utf8');
  assert.match(profile, /Correo: \{perfil\.email\}/); assert.doesNotMatch(profile, /\{(?:perfil|usuario)\.id\}<\/Text>/);
});
test('copias de panel/calendario/listas/reportes sin jerga de metadatos, conservan cifras y fechas útiles', () => {
  const panel = fs.readFileSync('src/screens/PanelProyectoScreen.tsx', 'utf8');
  assert.doesNotMatch(panel, /Total contable:|Corte del servidor:|Consultando un nuevo corte/);
  assert.match(panel, /Total: \{m\.total\}/); assert.match(panel, /Actualizado:/);
  const list = fs.readFileSync('src/components/TareasContent.tsx', 'utf8'); assert.doesNotMatch(list, /Progreso del backend:|registros de tareas y subtareas \(backend\)/);
  const calendar = fs.readFileSync('src/screens/CalendarioScreen.tsx', 'utf8'); assert.doesNotMatch(calendar, /intervalo consultado al servidor/);
});
const jsx = { jsx: (type, props) => ({ type, props }), jsxs: (type, props) => ({ type, props }) };
const nodes = t => !t || typeof t !== 'object' ? [] : Array.isArray(t) ? t.flatMap(nodes) : [t, ...nodes(t.props?.children)];
test('ErrorBanner realmente renderiza fallback seguro sin exponer UUID', () => {
  const Banner = load('components/ErrorBanner.tsx', { 'react-native': { Text: 'Text', View: 'View' }, 'react/jsx-runtime': jsx, '../api/client': client }).ErrorBanner;
  const tree = Banner({ mensaje: 'Usuario 12345678-abcd-abcd-abcd-123456789abc' });
  assert.doesNotMatch(JSON.stringify(tree), /12345678/); assert.match(JSON.stringify(tree), /No se pudo completar/);
});
test('dispositivos: render sin UUID ni token y revocación mantiene ID interno correcto', async () => {
  let cursor = 0; const state = [], calls = [], alerts = [];
  const push = { subscribe() {}, getSnapshot: () => 'Bearer secreto', revoke: async id => calls.push(id) };
  const react = { useState: initial => { const i = cursor++; if (!(i in state)) state[i] = initial; return [state[i], next => { state[i] = typeof next === 'function' ? next(state[i]) : next; }]; }, useRef: initial => { const i = cursor++; return state[i] ??= { current: initial }; }, useSyncExternalStore: (_s, snap) => snap() };
  const Component = load('components/PushControls.tsx', { react, 'react/jsx-runtime': jsx, 'react-native': { Text: 'Text', View: 'View', Alert: { alert: (...args) => alerts.push(args) } },
    '../auth/AuthContext': { useAuth: () => ({ push, capturarSesion: () => ({}), esSesionActual: () => true }) }, '../api/client': client,
    '../api/tokenStorage': { getToken: () => 'fixture' }, '../api/dispositivos': { dispositivosApi: { listar: async () => ({ datos: [{ id: '12345678-abcd-abcd-abcd-123456789abc', plataforma: 'ANDROID' }], meta: { totalPaginas: 1 } }) } },
    './PrimaryButton': { PrimaryButton: 'PrimaryButton' }, './FormField': { FormField: 'FormField' }, './ErrorBanner': { ErrorBanner: 'ErrorBanner' } }).PushControls;
  const render = () => { cursor = 0; return Component(); };
  nodes(render()).find(n => n.props?.titulo === 'Consultar mis dispositivos').props.onPress(); for (let i = 0; i < 15; i++) await Promise.resolve();
  const tree = render(), texts = nodes(tree).filter(n => n.type === 'Text').map(n => n.props.children);
  assert.doesNotMatch(JSON.stringify(texts), /12345678|Bearer secreto/); assert.match(JSON.stringify(texts), /Android/);
  nodes(tree).find(n => n.props?.titulo === 'Revocar dispositivo').props.onPress(); alerts[0][2][1].onPress(); for (let i = 0; i < 15; i++) await Promise.resolve();
  assert.deepEqual(plain(calls), ['12345678-abcd-abcd-abcd-123456789abc']);
});
test('recuperación usa rutas/payload públicos del contrato; respuesta200 no es evidencia de entrega SMTP', async () => {
  const calls = []; const api = load('api/auth.ts', { './client': { ApiRequestError: client.ApiRequestError, request: async (...args) => {
    calls.push(args); return { mensaje: 'Si el correo existe, se envió un enlace.' };
  } } });
  await api.solicitarRecuperacion('qa@example.invalid'); await api.restablecerContrasena('a'.repeat(64), 'Fixture-123');
  assert.deepEqual(plain(calls[0]), ['/auth/recuperar', { method: 'POST', body: { email: 'qa@example.invalid' }, auth: false }]);
  assert.equal(calls[1][0], '/auth/restablecer'); assert.equal(calls[1][1].auth, false);
  assert.deepEqual(plain(calls[1][1].body), { token: 'a'.repeat(64), contrasenaNueva: 'Fixture-123' });
  assert.match(fs.readFileSync('src/screens/RecuperacionScreen.tsx', 'utf8'), /solicitarRecuperacion\(email\.trim\(\)\.toLowerCase\(\)\)/);
});
test('enlace reset contractual conserva token válido sin mostrarlo ni aceptarlo como identidad', () => {
  const link = load('lib/resetLink.ts'), token = 'a'.repeat(64);
  assert.equal(link.parseResetLink(`samproject://reset?token=${token}`).token, token);
  assert.equal(link.parseResetLink('samproject://reset?token=invalido').token, null);
  assert.equal(link.parseResetLink('https://ajeno.invalid/reset?token=invalido'), null);
  const src = fs.readFileSync('src/screens/RecuperacionScreen.tsx', 'utf8'); assert.doesNotMatch(src, /\{token\}<\/Text>|console\./);
});
