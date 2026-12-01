const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const ts = require('typescript');
const exportsModule = {};
vm.runInNewContext(ts.transpileModule(fs.readFileSync('src/lib/ChatSessionReducer.ts', 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText, { exports: exportsModule }); // Sin require, reloj, red, storage ni globals de host.
const { initialChatState, reduceChatSession: reduce } = exportsModule;
const context = Object.freeze({ usuarioId: 'u', proyectoId: 'p', generation: 1, tokenVersion: 1 });
const open = () => reduce(initialChatState(), { tipo: 'abrir', context }).state;
const ask = state => reduce(state, { tipo: 'preguntar', context, texto: ' ¿Avance? ' });
const reply = (request, patch = {}) => ({ tipo: 'respuesta', context, token: request.command.token, texto: 'Texto sintético', ...patch });
test('apertura explícita y pregunta literal: comando mínimo, sin historial/contexto proveedor', () => {
  const s = initialChatState();
  assert.equal(ask(s).command, null);
  const r = ask(open());
  assert.equal(r.state.messages[0].texto, ' ¿Avance? ');
  assert.deepEqual(Object.keys(r.command.payload), ['pregunta']);
  assert.equal(r.command.payload.pregunta, ' ¿Avance? ');
  assert.equal(r.state.messages.length, 1);
});
test('máximo una operación pendiente; mismatch no bloquea su respuesta válida', () => {
  const r = ask(open());
  assert.equal(ask(r.state).resultado, 'ocupado');
  const wrong = reduce(r.state, reply(r, { token: { ...r.command.token, operation: BigInt(999) } }));
  assert.equal(wrong.state, r.state);
  const done = reduce(wrong.state, reply(r));
  assert.equal(done.state.pending, null);
  assert.equal(done.state.messages[1].tipo, 'respuesta');
  assert.equal(reduce(done.state, reply(r)).state, done.state);
});
for (const tipo of ['cerrar', 'logout', 'acceso-invalidado']) test(`${tipo} purga; respuesta tardía y reapertura mismo proyecto no ABA`, () => {
  const old = ask(open());
  const closed = reduce(old.state, { tipo }).state;
  assert.equal(closed.context, null); assert.equal(closed.pending, null); assert.equal(closed.messages.length, 0);
  assert.equal(reduce(closed, reply(old)).state, closed);
  const fresh = ask(reduce(closed, { tipo: 'abrir', context }).state);
  assert.notEqual(fresh.command.token.session, old.command.token.session);
  assert.equal(reduce(fresh.state, reply(old)).state, fresh.state);
  assert.equal(reduce(fresh.state, reply(fresh)).state.pending, null);
});
for (const field of ['usuarioId', 'proyectoId', 'generation', 'tokenVersion']) test(`aislamiento ${field} y vuelta al contexto original`, () => {
  const r = ask(open());
  const changed = { ...context, [field]: typeof context[field] === 'string' ? 'otro' : 2 };
  assert.equal(reduce(r.state, reply(r, { context: changed })).state, r.state);
  const cleared = reduce(r.state, { tipo: 'contexto', context: changed }).state;
  assert.equal(cleared.messages.length, 0);
  const reopened = ask(reduce(cleared, { tipo: 'abrir', context }).state);
  assert.equal(reduce(reopened.state, reply(r)).state, reopened.state);
});
test('contexto nulo limpia; contexto igual conserva; abrir de nuevo siempre inicia sesión', () => {
  const r = ask(open());
  assert.equal(reduce(r.state, { tipo: 'contexto', context: { ...context } }).state, r.state);
  assert.equal(reduce(r.state, { tipo: 'contexto', context: null }).state.messages.length, 0);
  const reopened = reduce(r.state, { tipo: 'abrir', context }).state;
  assert.equal(reopened.messages.length, 0);
  assert.notEqual(reopened.session, r.state.session);
});
for (const codigo of ['conexion', 'no-disponible', 'limite', 'solicitud']) test(`error ${codigo} visible, no respuesta IA, permite siguiente intento explícito`, () => {
  const r = ask(open());
  const error = reduce(r.state, { tipo: 'error', context, token: r.command.token, codigo });
  assert.equal(error.command, null);
  assert.equal(error.state.messages[1].tipo, 'error');
  assert.equal(error.state.messages[1].codigo, codigo);
  const next = ask(error.state);
  assert.ok(next.command);
  assert.equal(reduce(next.state, reply(r)).state, next.state);
});
test('50 incluye preguntas, respuestas y errores; descarta solo más antiguos', () => {
  let s = open();
  for (let i = 0; i < 60; i++) {
    const r = reduce(s, { tipo: 'preguntar', context, texto: `Pregunta ${i}` });
    s = r.state; assert.ok(s.messages.length <= 50);
    s = reduce(s, i % 2 ? reply(r) : { tipo: 'error', context, token: r.command.token, codigo: 'conexion' }).state;
    assert.ok(s.messages.length <= 50);
  }
  assert.equal(s.messages.length, 50);
  assert.equal(s.messages[0].texto, 'Pregunta 35');
  assert.equal(s.messages[1].tipo, 'respuesta');
  assert.equal(s.messages[3].tipo, 'error');
});
test('validación no coerciona ni trunca ni inventa límite de texto; fallo inválido no consume pendiente', () => {
  for (const texto of ['', '   ', null, 7]) assert.equal(reduce(open(), { tipo: 'preguntar', context, texto }).resultado, 'invalido');
  const long = 'a'.repeat(10000);
  assert.equal(reduce(open(), { tipo: 'preguntar', context, texto: long }).command.payload.pregunta, long);
  const r = ask(open());
  for (const texto of ['', null]) assert.equal(reduce(r.state, reply(r, { texto })).state, r.state);
  assert.equal(reduce(r.state, { tipo: 'error', context, token: r.command.token, codigo: '__proto__' }).state, r.state);
  for (const c of [null, { ...context, usuarioId: '' }, { ...context, generation: NaN }]) {
    assert.equal(reduce(r.state, { tipo: 'abrir', context: c }).state.context, null);
  }
});
test('entradas frozen, copias allowlist y estado profundamente inmutable; reducción determinista', () => {
  const c = { ...context, secreto: 'no copiar' };
  const event = Object.freeze({ tipo: 'abrir', context: Object.freeze(c) });
  const s = reduce(initialChatState(), event).state;
  assert.equal(s.context.secreto, undefined);
  const r = ask(s);
  for (const x of [s, s.context, s.messages, r, r.state, r.state.pending, r.state.messages, r.state.messages[0], r.command, r.command.payload]) assert.ok(Object.isFrozen(x));
  assert.deepEqual(ask(s), r);
  assert.equal(s.messages.length, 0);
  assert.equal(reduce(r.state, Object.freeze(reply(r))).state.messages.length, 2);
});
