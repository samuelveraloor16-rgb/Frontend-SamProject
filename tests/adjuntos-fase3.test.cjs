const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const ts = require('typescript');
const { QueryClient, InfiniteQueryObserver, infiniteQueryOptions } = require('@tanstack/react-query');
function load(file, deps, globals = {}) {
  const exports = {};
  vm.runInNewContext(ts.transpileModule(fs.readFileSync(`src/${file}`, 'utf8'), { compilerOptions: {
    module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX,
  } }).outputText, { exports, require: n => { assert.ok(n in deps, n); return deps[n]; },
    Error, Date, URLSearchParams, Uint8Array, Blob, FormData, AbortController, setTimeout, clearTimeout, ...globals });
  return exports;
}
const metadata = (patch = {}) => ({ id: 'a', tareaId: 't', nombreArchivo: 'archivo.pdf', mimeType: 'application/pdf', tamanoBytes: 4,
  subidoPorId: 'autor', estado: 'LISTO', creadoEn: '2026-12-11T12:00:00.000Z', ...patch });
const page = (datos = [metadata()], cursor = null) => ({ datos, meta: { limite: 20, siguienteCursor: cursor } });
const json = (value, status = 200, url = 'https://qa.invalid/api/v1/tareas/t/adjuntos') => {
  const r = new Response(JSON.stringify(value), { status }); Object.defineProperty(r, 'url', { value: url }); return r;
};
function setup(fetch = () => {}, transferGlobals = {}) {
  let version = 1, unauthorized = 0;
  const client = load('api/client.ts', { './config': { API_BASE_URL: 'https://qa.invalid/api/v1' },
    './tokenStorage': { getToken: () => 'secreto', getTokenVersion: () => version } }, { fetch });
  client.setUnauthorizedHandler(() => unauthorized++);
  const api = load('api/adjuntos.ts', { './client': client });
  const transfer = load('api/adjuntosTransferencia.ts', { 'expo/fetch': { fetch }, './client': client, './adjuntos': api, './config': { API_BASE_URL: 'https://qa.invalid/api/v1' } }, transferGlobals);
  const logic = load('lib/adjuntosLectura.ts', { '../api/adjuntos': api, '../api/client': client, '@tanstack/react-query': { infiniteQueryOptions } });
  return { client, api, transfer, logic, rotar: () => version++, unauthorized: () => unauthorized };
}
const context = () => ({ jwt: 'privado', signal: new AbortController().signal, vigente: () => true });
test('GET real: scope tarea/subtarea sin agregar padre, cursor escapado y JWT solo header', async () => {
  const calls = [], s = setup(async (url, options) => { calls.push({ url, options }); return json(page([])); });
  await s.api.listarAdjuntos('sub /?', '+/?=&', new AbortController().signal);
  const { url, options } = calls[0];
  assert.match(url, /sub%20%2F%3F\/adjuntos/); assert.equal(new URL(url).searchParams.get('cursor'), '+/?=&');
  assert.equal(new URL(url).searchParams.get('limite'), '20'); assert.equal(options.headers.Authorization, 'Bearer secreto');
  assert.ok(!url.includes('secreto')); assert.equal(options.body, undefined);
});
test('allowlist rechaza URI/keys internas, otra tarea, estados internos y metadatos inválidos', async () => {
  for (const patch of [{ downloadURL: 'privado' }, { storageKey: 'key' }, { tareaId: 'otra' }, { estado: 'CUARENTENA' },
    { tamanoBytes: 0 }, { tamanoBytes: 5242881 }, { nombreArchivo: '../x.pdf' }, { nombreArchivo: 'C:\\x.pdf' },
    { nombreArchivo: 'file://x.pdf' }, { nombreArchivo: 'x\r\n.pdf' }, { nombreArchivo: '\ud800.pdf' },
    { nombreArchivo: 'x.png' }, { mimeType: 'text/html' }, { creadoEn: 'ayer' }]) {
    await assert.rejects(setup(async () => json(page([metadata(patch)]))).api.listarAdjuntos('t', null), e => e.statusCode === 502);
  }
});
test('lista valida ANALIZANDO/LISTO, vacío real distinto de error y rechaza cursor excedido/duplicados', async () => {
  for (const estado of ['ANALIZANDO', 'LISTO']) assert.equal((await setup(async () => json(page([metadata({ estado })]))).api.listarAdjuntos('t', null)).datos[0].estado, estado);
  assert.equal((await setup(async () => json(page([]))).api.listarAdjuntos('t', null)).datos.length, 0);
  await assert.rejects(setup(async () => json(page([metadata(), metadata()]))).api.listarAdjuntos('t', null));
  await assert.rejects(setup(async () => json(page())).api.listarAdjuntos('t', 'x'.repeat(2049)));
});
test('MIME desconocido o no textual falla cerrado sin coerción ni TypeError de prototipo', () => {
  const { api } = setup();
  for (const mime of ['toString', '__proto__', 'constructor', null, {}, ['application/pdf']]) {
    assert.equal(api.archivoAdjuntoValido('archivo.pdf', mime, 4), false);
    assert.throws(() => api.validarAdjunto(metadata({ mimeType: mime })), e => e.statusCode === 502);
  }
  for (const size of [NaN, Infinity, -1, 0, 1.5, 5242881, '4']) assert.equal(api.archivoAdjuntoValido('archivo.pdf', 'application/pdf', size), false);
  assert.equal(api.archivoAdjuntoValido('archivo.PDF', 'application/pdf', 5242880), true);
});
test('errores 400/401/403/404/429/503 no se convierten en cero; 401 invalida solo sesión origen', async () => {
  for (const status of [400, 401, 403, 404, 429, 503]) {
    const s = setup(async () => json({ message: 'interno' }, status));
    await assert.rejects(s.api.listarAdjuntos('t', null), e => e.statusCode === status);
    assert.ok(s.logic.mensajeAdjuntos(new s.client.ApiRequestError(status, '', [])));
    assert.equal(s.unauthorized(), status === 401 ? 1 : 0);
  }
});
test('respuesta tardía de otra sesión se descarta', async () => {
  let resolve; const s = setup(() => new Promise(r => { resolve = r; }));
  const pending = s.api.listarAdjuntos('t', null); s.rotar(); resolve(json(page()));
  await assert.rejects(pending, e => e.error === 'SessionChanged');
});
test('TanStack: paginar cursor opaco, reset comienza corte y sesiones aíslan caché, retry false', async () => {
  const calls = [], s = setup(async url => { const cursor = new URL(url).searchParams.get('cursor'); calls.push(cursor); return json(page([], cursor ? null : 'opaco')); });
  const options = s.logic.adjuntosLecturaOptions('t', 'sesionA', () => true, () => {});
  assert.equal(options.retry, false); assert.equal(options.gcTime, 0);
  const client = new QueryClient(), observer = new InfiniteQueryObserver(client, options), off = observer.subscribe(() => {});
  try {
    await observer.refetch(); await observer.fetchNextPage(); assert.equal(observer.getCurrentResult().data.pages.length, 2);
    calls.length = 0; await client.resetQueries({ queryKey: options.queryKey, exact: true }); assert.deepEqual(calls, [null]);
    assert.notDeepEqual(options.queryKey, s.logic.adjuntosKey('t', 'sesionB'));
  } finally { off(); client.clear(); }
});
test('permisos UI no inventan admin; autor/admin actuales y activo, archivado siempre readonly', () => {
  const { api } = setup();
  assert.equal(api.puedeEliminarAdjunto(metadata(), 'otro', 'MIEMBRO', false), false);
  assert.equal(api.puedeEliminarAdjunto(metadata(), 'autor', null, false), false);
  assert.equal(api.puedeEliminarAdjunto(metadata(), 'autor', 'MIEMBRO', false), true);
  assert.equal(api.puedeEliminarAdjunto(metadata(), 'otro', 'ADMINISTRADOR', false), true);
  assert.equal(api.puedeEliminarAdjunto(metadata(), 'autor', 'ADMINISTRADOR', true), false);
});
const contentHeaders = () => ({ 'Content-Type': 'application/pdf', 'Content-Length': '4', 'Content-Disposition': 'attachment; filename="adjunto.pdf"',
  'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff', 'Content-Security-Policy': "sandbox; default-src 'none'" });
function binary(body = new Uint8Array([1, 2, 3, 4]), patch = {}, status = 200) {
  const r = new Response(body, { status, headers: { ...contentHeaders(), ...patch } });
  Object.defineProperty(r, 'url', { value: 'https://qa.invalid/api/v1/adjuntos/a/contenido' }); return r;
}
test('descarga JWT sin URLtoken, no redirect y conserva bytes exactos', async () => {
  let call; const s = setup(async (url, options) => { call = { url, options }; return binary(); });
  assert.deepEqual([...await s.transfer.descargarAdjunto(metadata(), context())], [1, 2, 3, 4]);
  assert.ok(!call.url.includes('privado')); assert.equal(call.options.headers.Authorization, 'Bearer privado');
  assert.equal(call.options.redirect, 'error'); assert.equal(call.options.credentials, 'omit');
});
test('descarga rechaza truncado/exceso, inline, nosniff ausente, MIME/longitud/CSP/caché incorrectos', async () => {
  for (const headers of [{ 'Content-Length': '3' }, { 'Content-Length': '' }, { 'Content-Type': 'text/html' },
    { 'Content-Disposition': 'inline' }, { 'X-Content-Type-Options': '' }, { 'Content-Security-Policy': '' }, { 'Cache-Control': 'public' }, { 'Content-Encoding': 'gzip' }]) {
    await assert.rejects(setup(async () => binary(undefined, headers)).transfer.descargarAdjunto(metadata(), context()), e => e.statusCode === 502);
  }
  for (const bytes of [new Uint8Array([1]), new Uint8Array(5)]) await assert.rejects(setup(async () => binary(bytes)).transfer.descargarAdjunto(metadata(), context()), e => e.statusCode === 502);
});
test('descarga no sigue redirects ni acepta 206/304/503/ANALIZANDO', async () => {
  for (const status of [206, 304, 503]) await assert.rejects(setup(async () => binary(status === 304 ? null : undefined, {}, status)).transfer.descargarAdjunto(metadata(), context()));
  await assert.rejects(setup(() => { throw Error('no debe llamar'); }).transfer.descargarAdjunto(metadata({ estado: 'ANALIZANDO' }), context()), e => e.statusCode === 409);
  await assert.rejects(setup(async () => { const r = binary(); Object.defineProperty(r, 'redirected', { value: true }); return r; }).transfer.descargarAdjunto(metadata(), context()));
});
test('cancelación real mientras lee el stream descarta bytes', async () => {
  let start; const started = new Promise(r => { start = r; });
  const s = setup(async () => binary(new ReadableStream({ start() { start(); } })));
  const abort = new AbortController(), pending = s.transfer.descargarAdjunto(metadata(), { ...context(), signal: abort.signal });
  await started; abort.abort(); await assert.rejects(pending, e => e.statusCode === -1);
});
test('cambio de sesión antes de liberar descarga descarta resultado', async () => {
  let valid = true;
  const s = setup(async () => { valid = false; return binary(); });
  await assert.rejects(s.transfer.descargarAdjunto(metadata(), { ...context(), vigente: () => valid }));
});
test('descarga usa snapshot de metadata: mutar el objeto durante fetch no cambia MIME ni tamaño autorizados', async () => {
  const a = metadata();
  const s = setup(async () => { a.mimeType = 'image/png'; a.tamanoBytes = 5242880; a.id = 'otro'; return binary(); });
  assert.deepEqual([...await s.transfer.descargarAdjunto(a, context())], [1, 2, 3, 4]);
});
test('descarga fallida borra el buffer parcial propio antes de rechazar', async () => {
  const allocated = [];
  class TrackedBytes extends Uint8Array { constructor(...args) { super(...args); allocated.push(this); } }
  const s = setup(async () => binary(new Uint8Array([1, 2])), { Uint8Array: TrackedBytes });
  await assert.rejects(s.transfer.descargarAdjunto(metadata(), context()), e => e.statusCode === 502);
  assert.equal(allocated.length, 1); assert.deepEqual([...allocated[0]], [0, 0, 0, 0]);
});
test('upload real multipart único: bytes/nombre/MIME estables, clave igual tras503, sin retry automático', async () => {
  const calls = []; const s = setup(async (url, options) => { calls.push({ url, options });
    return calls.length === 1 ? json({}, 503, url) : json(metadata({ estado: 'ANALIZANDO' }), 202, url); });
  const bytes = new Uint8Array([1, 2, 3, 4]), intent = s.transfer.crearIntencionAdjunto('t', 'archivo.pdf', 'application/pdf', bytes, 'clave-1');
  bytes[0] = 9;
  await assert.rejects(intent.enviar(context()), e => e.statusCode === 503); assert.equal(calls.length, 1);
  await intent.enviar(context()); assert.equal(calls.length, 2);
  for (const { options } of calls) {
    assert.equal(options.headers['Idempotency-Key'], 'clave-1'); assert.equal(options.headers['Content-Type'], undefined);
    assert.deepEqual([...options.body.keys()], ['archivo']); const file = options.body.get('archivo');
    assert.equal(file.name, 'archivo.pdf'); assert.equal(file.type, 'application/pdf'); assert.deepEqual([...new Uint8Array(await file.arrayBuffer())], [1, 2, 3, 4]);
  }
  intent.descartar(); await assert.rejects(intent.enviar(context()));
});
test('intención: doble envío bloqueado y vencimiento24h no crea clave ni solicitud nueva', async () => {
  let resolve, now = 0, calls = 0;
  const s = setup((url) => { calls++; return new Promise(r => { resolve = () => r(json(metadata({ estado: 'ANALIZANDO' }), 202, url)); }); });
  const i = s.transfer.crearIntencionAdjunto('t', 'archivo.pdf', 'application/pdf', new Uint8Array(4), 'clave', () => now);
  const pending = i.enviar(context()); await assert.rejects(i.enviar(context()), e => e.statusCode === 409); resolve(); await pending;
  now = 86400000; await assert.rejects(i.enviar(context())); assert.equal(calls, 1);
});
test('intención no se puede reusar con otra credencial ni después de perder sesión original', async () => {
  let valid = true, calls = 0;
  const s = setup(async url => { calls++; return json({}, 503, url); });
  const i = s.transfer.crearIntencionAdjunto('t', 'archivo.pdf', 'application/pdf', new Uint8Array(4), 'clave');
  const origin = { ...context(), vigente: () => valid };
  await assert.rejects(i.enviar(origin));
  await assert.rejects(i.enviar({ ...context(), jwt: 'otra' }), e => e.statusCode === -1);
  valid = false; await assert.rejects(i.enviar(context()), e => e.statusCode === -1); assert.equal(calls, 1);
});
test('DELETE real202 pendiente físico, misma clave retry, no body ni DELETE tarea, no aceptar204', async () => {
  const calls = [], s = setup(async (url, options) => { calls.push({ url, options }); return json({ id: 'a', estado: 'ELIMINACION_PENDIENTE' }, 202, url); });
  const intention = s.transfer.crearIntencionEliminarAdjunto('a', 'delete-1'); await intention(context()); await intention(context());
  for (const { url, options } of calls) { assert.ok(url.endsWith('/adjuntos/a')); assert.equal(options.method, 'DELETE'); assert.equal(options.body, undefined); assert.equal(options.headers['Idempotency-Key'], 'delete-1'); }
  const bad = setup(async url => { const r = new Response(null, { status: 204 }); Object.defineProperty(r, 'url', { value: url }); return r; });
  await assert.rejects(bad.transfer.crearIntencionEliminarAdjunto('a', 'key')(context()));
});
test('UI consulta real y errores legibles; sin uploads, fakeopen/delete ni inferencia de capacidades', () => {
  const source = fs.readFileSync('src/components/AdjuntosSection.tsx', 'utf8');
  assert.doesNotMatch(source, /crearIntencion|prepararDescarga|seleccionarIntencion|Linking|mock|capabilities|puedeEliminarAdjunto/);
  assert.match(source, /query\.isError/); assert.match(source, /Reintentar consulta/); assert.match(source, /a\.nombreArchivo/);
  assert.doesNotMatch(source, />\{a\.(?:id|subidoPorId|uri|url)\}/);
  assert.match(fs.readFileSync('src/screens/TareaDetalleScreen.tsx', 'utf8'), /<AdjuntosSection/);
});
test('host UI ejecutado: error503 oculta metadata cacheada, sin vacío falso; éxito conserva nombre y cursor', () => {
  const s = setup(); let query = {}, removed = 0, reset = 0, next = 0;
  const jsx = (type, props) => ({ type, props });
  const ui = load('components/AdjuntosSection.tsx', {
    react: { useState: v => [v, () => {}], useEffect: fn => fn() }, 'react/jsx-runtime': { jsx, jsxs: jsx },
    'react-native': { Text: 'Text', View: 'View' }, '@react-navigation/native': { useIsFocused: () => true },
    '@tanstack/react-query': { useInfiniteQuery: () => query, useQueryClient: () => ({ removeQueries: () => removed++, resetQueries: () => reset++ }) },
    '../auth/AuthContext': { useAuth: () => ({ capturarSesion: () => null }) },
    '../lib/adjuntosLectura': s.logic, './PrimaryButton': { PrimaryButton: 'Button' },
  });
  const render = () => ui.AdjuntosLectura({ tareaId: 't', sesion: 's', vigente: () => true });
  const walk = n => !n || typeof n !== 'object' ? [] : [n, ...[n.props?.children].flat(Infinity).flatMap(walk)];
  query = { data: { pages: [page()] }, isError: true, error: new s.client.ApiRequestError(503, '', []), isFetching: false };
  let tree = render(), text = JSON.stringify(tree);
  assert.match(text, /no están disponibles por el momento/); assert.doesNotMatch(text, /archivo.pdf|No hay adjuntos visibles/);
  walk(tree).find(n => n.type === 'Button').props.onPress(); assert.equal(reset, 1);
  query = { data: { pages: [page()] }, hasNextPage: true, isFetching: false, fetchNextPage: () => next++ };
  tree = render(); assert.match(JSON.stringify(tree), /archivo.pdf/); assert.doesNotMatch(JSON.stringify(tree), /subidoPorId|autor/);
  walk(tree).find(n => n.props?.titulo === 'Consultar más adjuntos').props.onPress(); assert.equal(next, 1);
  query = { ...query, isError: true, error: new s.client.ApiRequestError(403, '', []) };
  tree = render(); assert.equal(removed, 1); assert.doesNotMatch(JSON.stringify(tree), /archivo.pdf/);
});
function nativeSetup({ canceled = false, size = 4, value = [1, 2, 3, 4], name = 'original.pdf', failWrite = false } = {}) {
  const s = setup(async () => binary()), files = new Map(), dirs = new Set(); let sequence = 0;
  class Directory {
    constructor(parent, name) { this.uri = `${parent.uri}/${name}`; }
    get exists() { return dirs.has(this.uri); }
    create() { dirs.add(this.uri); }
    list() { return [...files.keys()].filter(p => p.startsWith(`${this.uri}/`)).map(p => { const f = new File({ uri: '' }, p.split('/').at(-1)); f.uri = p; return f; }); }
    delete() { assert.ok(this.uri.startsWith('cache/samproject-adjuntos-v1/')); assert.equal(this.list().length, 0); dirs.delete(this.uri); }
  }
  class File {
    constructor(parent, name) { this.uri = `${parent.uri}/${name}`; this.name = name; }
    get size() { return files.get(this.uri)?.length ?? size; }
    create() { files.set(this.uri, new Uint8Array()); }
    async write(bytes) { if (failWrite) throw Error('disk'); files.set(this.uri, bytes.slice()); }
    delete() { assert.ok(this.uri.startsWith('cache/samproject-adjuntos-v1/')); files.delete(this.uri); }
    static async pickFileAsync(options) {
      assert.equal(options.multipleFiles, false); assert.equal(options.mimeTypes.length, 3);
      return { canceled, result: canceled ? null : { name, type: 'application/pdf', size, uri: 'content://user/original',
        readableStream: () => new ReadableStream({ start(c) { c.enqueue(new Uint8Array(value)); c.close(); } }) } };
    }
  }
  const native = load('lib/expoAdjuntos.ts', { 'expo-file-system': { File, Directory, Paths: { cache: { uri: 'cache' } } },
    expo: { uuid: { v4: () => `operation-${++sequence}` } }, 'react-native': { Platform: { OS: 'android' } },
    '../api/adjuntos': s.api, '../api/adjuntosTransferencia': s.transfer });
  return { native, files, dirs, s };
}
test('picker Expo58 existente: cancelación, nombre seguro, límites y tamaño cambiante; no borra original', async () => {
  assert.equal(await nativeSetup({ canceled: true }).native.seleccionarIntencionAdjunto('t', context()), null);
  for (const options of [{ size: 5242881 }, { size: 0 }, { name: '../x.pdf' }, { size: 3 }, { size: 5 }]) {
    await assert.rejects(nativeSetup(options).native.seleccionarIntencionAdjunto('t', context()));
  }
  const { native, files } = nativeSetup(), abort = new AbortController();
  const intent = await native.seleccionarIntencionAdjunto('t', { ...context(), signal: abort.signal });
  assert.equal(intent.nombre, 'original.pdf'); assert.equal(files.size, 0);
  abort.abort(); await assert.rejects(intent.enviar(context())); intent.descartar();
});
test('privado nativo: bytes exactos/nombre fijo, abort limpia solo copia propia; escritura fallida no deja archivo', async () => {
  const { native, files } = nativeSetup(), abort = new AbortController();
  const archivo = await native.prepararDescargaAdjunto(metadata(), { ...context(), signal: abort.signal });
  const [[path, bytes]] = files;
  assert.match(path, /^cache\/samproject-adjuntos-v1\/operation-1\/adjunto.pdf$/); assert.deepEqual([...bytes], [1, 2, 3, 4]);
  assert.equal(archivo.usar(uri => uri), path); abort.abort(); assert.equal(files.size, 0);
  assert.throws(() => archivo.usar(() => assert.fail())); archivo.limpiar();
  const broken = nativeSetup({ failWrite: true });
  await assert.rejects(broken.native.prepararDescargaAdjunto(metadata(), context())); assert.equal(broken.files.size, 0);
});
test('temporal conserva MIME y extensión de snapshot verificado aunque cambie metadata durante descarga', async () => {
  const a = metadata(), { native, files, s } = nativeSetup();
  const download = s.transfer.descargarAdjunto;
  s.transfer.descargarAdjunto = async (...args) => { const bytes = await download(...args); a.mimeType = 'image/png'; return bytes; };
  const archivo = await native.prepararDescargaAdjunto(a, context());
  archivo.usar((uri, mime) => { assert.match(uri, /adjunto\.pdf$/); assert.equal(mime, 'application/pdf'); });
  archivo.limpiar(); assert.equal(files.size, 0);
});
