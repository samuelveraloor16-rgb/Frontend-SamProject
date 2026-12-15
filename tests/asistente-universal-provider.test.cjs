const test = require('node:test');
const assert = require('node:assert/strict');
const ts = require('typescript');
const fs = require('node:fs');
const vm = require('node:vm');
function setup() {
  let cursor = 0, effects = [], states = [], pending = [], current = true, sessionListener = () => {};
  const instances = [], calls = [];
  const auth = { estado: 'autenticado', usuario: { id: 'u1' }, capturarSesion: () => ({ usuarioId: 'u1', generation: 1, tokenVersion: 1 }),
    esSesionActual: () => current, subscribeSesion: fn => { sessionListener = fn; return () => { sessionListener = () => {}; }; } };
  const same = (a, b) => a && b && a.length === b.length && a.every((x, i) => x === b[i]);
  const react = { createContext: () => ({ Provider: 'Provider' }), useContext: () => null,
    useState(init) { const i = cursor++; if (!(i in states)) states[i] = typeof init === 'function' ? init() : init; return [states[i], v => { states[i] = v; }]; },
    useSyncExternalStore: (_sub, snapshot) => snapshot(),
    useEffect(fn, deps) { const i = cursor++; if (!same(effects[i]?.deps, deps)) pending.push(() => { effects[i]?.cleanup?.(); effects[i] = { deps, cleanup: fn() }; }); } };
  class Host { dispose() { calls.push('host-dispose'); } }
  class Controller { constructor(deps) { this.deps = deps; this.disposed = false; instances.push(this); } iniciar() { calls.push('iniciar'); return Promise.resolve(); } dispose() { this.disposed = true; calls.push('dispose'); } }
  const modules = { react, 'react/jsx-runtime': { jsx: (type, props) => ({ type, props }), jsxs: (type, props) => ({ type, props }) },
    '../auth/AuthContext': { useAuth: () => auth }, './ChatHost': { ChatHost: Host }, 'expo-crypto': { randomUUID: () => '11111111-1111-4111-8111-111111111111' },
    './ChatSubmission': { ChatUniversalSubmission: Controller }, './expoUniversalIntentStore': { universalIntentStore: {} },
    '../api/asistenteUniversal': { consultarUniversal() {}, obtenerConsumoUniversal() {}, obtenerHistorialUniversal() {} } };
  const exports = {}, source = fs.readFileSync('src/lib/ChatHostContext.tsx', 'utf8');
  vm.runInNewContext(ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX } }).outputText,
    { exports, require: name => { assert.ok(modules[name], name); return modules[name]; }, Set });
  return { instances, calls, render() { cursor = 0; const tree = exports.ChatHostProvider({ children: 'child' }); const run = pending; pending = []; run.forEach(fn => fn()); return tree; },
    logout() { current = false; sessionListener(); }, cleanup() { effects.forEach(x => x?.cleanup?.()); }, auth };
}
test('un controlador por sello y descarte síncrono al cambiar sesión', () => {
  const f = setup(); f.render(); f.render(); assert.equal(f.instances.length, 1); const c = f.instances[0];
  assert.equal(c.deps.vigente(), true); f.logout(); assert.equal(c.disposed, true); assert.equal(c.deps.vigente(), false); f.cleanup();
});
test('desmontaje destruye controlador y no comparte estado entre montajes', () => {
  const a = setup(); a.render(); a.cleanup(); assert.equal(a.instances[0].disposed, true);
  const b = setup(); b.render(); assert.notEqual(a.instances[0], b.instances[0]); b.cleanup();
});
