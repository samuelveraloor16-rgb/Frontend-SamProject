const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');
function loader(overrides = {}, globals = {}) {
  const cache = new Map();
  function load(file) {
    if (cache.has(file)) return cache.get(file);
    const exports = {};
    vm.runInNewContext(ts.transpileModule(fs.readFileSync(file, 'utf8'), {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
    }).outputText, { ...globals, exports, require: name => {
      if (Object.hasOwn(overrides, name)) return overrides[name];
      assert.ok(name.startsWith('.'), `No external dependency: ${name}`);
      return load(path.join(path.dirname(file), name + '.ts'));
    } });
    cache.set(file, exports); return exports;
  }
  return load;
}
const load = loader();
const { ChatHost } = load('src/lib/ChatHost.ts');
const { SessionController } = load('src/auth/SessionController.ts');
async function fixture() {
  let token = null, version = 0, user = 'u';
  const usuario = () => ({ id: user, nombre: 'Sintético' });
  const session = new SessionController({
    loadToken: async () => null, getToken: () => token, getTokenVersion: () => version,
    clearToken: async () => { token = null; version++; },
    saveToken: async value => { token = value; version++; },
    perfil: async () => usuario(), logout: async () => {},
    login: async () => ({ usuario: usuario(), accessToken: 'synthetic' }),
    registro: async () => { throw Error('Not used'); }, clearCache: () => {},
    status: () => 0, storageCritical: () => false,
  });
  await session.bootstrap(); await session.iniciarSesion('', '');
  const auth = { capturarSesion: session.capturarSesion, esSesionActual: session.esSesionActual,
    subscribeSesion: session.subscribe };
  const host = new ChatHost(auth);
  return { host, session, auth, user: value => { user = value; } };
}
function deferred() {
  let resolve, reject;
  const promise = new Promise((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
}
module.exports = { fixture, loader, deferred };
