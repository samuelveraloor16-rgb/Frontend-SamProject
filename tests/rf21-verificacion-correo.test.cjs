const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const ts = require('typescript');

function load(file, deps = {}, globals = {}) {
  const source = fs.readFileSync(file, 'utf8');
  const js = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText;
  const exports = {};
  vm.runInNewContext(js, { exports, require: name => { assert.ok(name in deps, `dependencia ${name}`); return deps[name]; }, Error, JSON, Math, ...globals });
  return exports;
}

const plain = value => JSON.parse(JSON.stringify(value));
const token = 'a'.repeat(64);

function apiWithFetch(fetch) {
  const client = load('src/api/client.ts', {
    './config': { API_BASE_URL: 'https://api.example/api/v1' },
    './tokenStorage': { getToken: () => 'jwt-actual', getTokenVersion: () => 4 },
  }, { fetch });
  return { client, api: load('src/api/verificacionCorreo.ts', { './client': client }) };
}

test('estado y solicitud usan rutas exactas, JWT y POST sin body', async () => {
  const calls = [];
  const { api } = apiWithFetch(async (url, options) => {
    calls.push({ url, options });
    const body = url.endsWith('/solicitar')
      ? { mensaje: 'Si la dirección actual puede verificarse, recibirás un enlace temporal.' }
      : { email: 'ana@example.com', verificado: false, verificadoEn: null };
    return new Response(JSON.stringify(body), { status: 200 });
  });
  assert.deepEqual(plain(await api.obtenerEstadoVerificacionCorreo()), { email: 'ana@example.com', verificado: false, verificadoEn: null });
  await api.solicitarVerificacionCorreo();
  assert.equal(calls[0].url, 'https://api.example/api/v1/perfil/correo/verificacion');
  assert.equal(calls[0].options.headers.Authorization, 'Bearer jwt-actual');
  assert.equal(calls[1].url, 'https://api.example/api/v1/perfil/correo/verificacion/solicitar');
  assert.equal(calls[1].options.method, 'POST');
  assert.equal(calls[1].options.body, undefined);
  assert.equal(calls[1].options.headers['Content-Type'], undefined);
});

test('confirmación pública envía únicamente token y nunca Authorization', async () => {
  let call;
  const { api } = apiWithFetch(async (url, options) => {
    call = { url, options };
    return new Response(JSON.stringify({ mensaje: 'Correo verificado correctamente' }), { status: 200 });
  });
  await api.confirmarVerificacionCorreo(token);
  assert.equal(call.url, 'https://api.example/api/v1/perfil/correo/verificacion/confirmar');
  assert.deepEqual(JSON.parse(call.options.body), { token });
  assert.equal(call.options.headers.Authorization, undefined);
});

test('429 y offline se conservan sin reintento automático', async () => {
  for (const mode of ['429', 'offline']) {
    let calls = 0;
    const { api } = apiWithFetch(async () => {
      calls++;
      if (mode === 'offline') throw new Error('sin red');
      return new Response(JSON.stringify({ message: 'limitado', error: 'Too Many Requests' }), { status: 429, headers: { 'Retry-After': '60' } });
    });
    await assert.rejects(api.solicitarVerificacionCorreo(), error => error.statusCode === (mode === '429' ? 429 : 0));
    assert.equal(calls, 1);
  }
});

test('respuestas inválidas de estado nunca inventan Pendiente o Verificado', async () => {
  for (const body of [{}, { email: 'a@b.co', verificado: 'sí', verificadoEn: null }, { email: 'a@b.co', verificado: true }]) {
    const { api } = apiWithFetch(async () => new Response(JSON.stringify(body), { status: 200 }));
    await assert.rejects(api.obtenerEstadoVerificacionCorreo(), error => error.statusCode === 502);
  }
});

test('enlace válido exige 64 hex minúsculos y RF03 permanece separado', () => {
  const verify = load('src/lib/verifyEmailLink.ts');
  const reset = load('src/lib/resetLink.ts');
  assert.deepEqual(plain(verify.parseVerifyEmailLink(`samproject://verify-email?token=${token}`)), { token });
  for (const url of [
    `samproject://verify-email?token=${'A'.repeat(64)}`,
    `samproject://verify-email?token=${'a'.repeat(63)}`,
    `samproject://verify-email?token=${token}&otro=1`,
    `samproject://reset?token=${token}`,
  ]) assert.equal(verify.parseVerifyEmailLink(url)?.token ?? null, null);
  assert.equal(reset.parseResetLink(`samproject://verify-email?token=${token}`), null);
  assert.deepEqual(plain(reset.parseResetLink(`samproject://reset?token=${token}`)), { token });
});

test('coordinador consume el secreto una vez, lo limpia y suprime duplicados', () => {
  const { VerifyEmailLinkCoordinator } = load('src/lib/verifyEmailLink.ts');
  const coordinator = new VerifyEmailLinkCoordinator();
  const first = coordinator.receive(`samproject://verify-email?token=${token}`);
  assert.equal(coordinator.consume(first.id), token);
  assert.equal(coordinator.consume(first.id), null);
  coordinator.close(first.id);
  assert.equal(coordinator.receive(`samproject://verify-email?token=${token}`), null);
  const invalid = coordinator.receive('samproject://verify-email?token=malformado');
  assert.equal(invalid.token, null);
  assert.notEqual(invalid.id, first.id);
});

test('PATCH de perfil normaliza email y adopta evidencia revocada del servidor', async () => {
  const client = { ApiRequestError: class extends Error {}, esEscrituraIncierta: () => false, mensajeDeError: () => 'error' };
  const { ProfileWriteCoordinator } = load('src/auth/ProfileWriteCoordinator.ts', { '../api/client': client });
  const sello = { usuarioId: 'u1', generation: 1, tokenVersion: 2 };
  let input;
  const updated = { id: 'u1', nombre: 'Ana', email: 'nuevo@example.com', fotoUrl: null, creadoEn: 'x' };
  const coordinator = new ProfileWriteCoordinator({
    credencial: () => ({ usuarioId: 'u1', tokenVersion: 2 }), sello: () => sello, credencialVigente: () => true,
    actualizarUsuario: () => {}, guardar: async value => { input = value; return updated; }, consultar: async () => updated,
    cambiar: async () => {}, salir: async () => {},
  });
  coordinator.adoptar({ ...updated, email: 'anterior@example.com' });
  coordinator.editarEmail(' NUEVO@EXAMPLE.COM ');
  const result = await coordinator.guardar();
  assert.deepEqual(plain(input), { email: 'nuevo@example.com' });
  assert.equal(result.email, 'nuevo@example.com');
  assert.equal(coordinator.getSnapshot().originalEmail, 'nuevo@example.com');
});

test('UI presenta estados, enviar/reenviar y refresca tras cambiar email', () => {
  const section = fs.readFileSync('src/components/VerificacionCorreoSection.tsx', 'utf8');
  const profile = fs.readFileSync('src/screens/PerfilScreen.tsx', 'utf8');
  assert.match(section, /'Verificado'\s*:\s*'Pendiente'/);
  assert.match(section, /solicitado \? 'Reenviar enlace' : 'Enviar enlace'/);
  assert.match(section, /statusCode === 429/);
  assert.match(section, /parseInstante\(estado\.verificadoEn\)/);
  assert.match(section, /Verificado el/);
  assert.match(profile, /actualizado\.email !== emailAnterior/);
  assert.match(profile, /consultado\.email !== emailAnterior/);
  assert.match(profile, /setRevisionVerificacion/);
});

test('respuesta tardía se aísla por sesión y la confirmación no comparte UI con reset', () => {
  const screen = fs.readFileSync('src/screens/VerificarCorreoScreen.tsx', 'utf8');
  const nav = fs.readFileSync('src/navigation/AppNavigator.tsx', 'utf8');
  assert.match(screen, /sello && !esSesionActual\(sello\)/);
  assert.match(screen, /let activo = true/);
  assert.match(screen, /if \(!activo\) return/);
  assert.match(screen, /obtenerEstadoVerificacionCorreo/);
  assert.match(nav, /VerificarCorreoScreen/);
  assert.match(nav, /ResetScreen/);
  assert.match(nav, /parseVerifyEmailLink/);
});

test('token no se persiste, registra ni se mezcla con almacenamiento RF03', () => {
  const files = ['src/api/verificacionCorreo.ts', 'src/lib/verifyEmailLink.ts', 'src/screens/VerificarCorreoScreen.tsx'];
  const source = files.map(file => fs.readFileSync(file, 'utf8')).join('\n');
  assert.doesNotMatch(source, /SecureStore|AsyncStorage|console\.|saveToken|loadToken|resetOperation/);
  assert.doesNotMatch(source, /usuarioId\s*[:,]|email\s*[:,]\s*token/);
});

test('registro, login y uso normal no quedan condicionados por verificación', () => {
  const files = ['src/auth/AuthContext.tsx', 'src/screens/LoginScreen.tsx', 'src/screens/RegistroScreen.tsx'];
  const source = files.map(file => fs.readFileSync(file, 'utf8')).join('\n');
  assert.doesNotMatch(source, /verificacionCorreo|VerificacionCorreo|verify-email/);
  const nav = fs.readFileSync('src/navigation/AppNavigator.tsx', 'utf8');
  assert.match(nav, /const autenticado = estado === 'autenticado' && usuario != null/);
  assert.doesNotMatch(nav, /autenticado\s*=.*verific/i);
});
