const test = require('node:test');
const assert = require('node:assert/strict');
const { fixture } = require('./rf27-confirmation-fixture.cjs');

test('ticket actual pendiente: invalidación puntual impide confirmación y preguntas', async () => {
  const { host, session } = await fixture();
  const ticket = host.abrirChat('A'), seal = session.capturarSesion();
  assert.equal(host.getSnapshot().context, null);
  assert.equal(host.invalidarTicket(ticket, seal), true);
  assert.equal(host.confirmarAcceso(ticket, seal), false);
  assert.equal(host.preguntar('no'), null); host.dispose();
});
test('revocación del ticket actual ya confirmado purga y rechaza respuestas pendientes', async () => {
  const { host, session } = await fixture();
  const ticket = host.abrirChat('A'), seal = session.capturarSesion();
  assert.equal(host.confirmarAcceso(ticket, seal), true);
  const command = host.preguntar('privado');
  assert.equal(host.invalidarTicket(ticket, seal), true);
  assert.equal(host.getSnapshot().messages.length, 0);
  assert.equal(host.respuesta(command, 'late'), false);
  assert.equal(host.invalidarTicket(ticket, seal), false); host.dispose();
});
for (const event of ['error', 'timeout', 'revocación', 'success']) {
  test(`T1 close/reopen mismo contexto+sello: ${event} tardío no afecta T2`, async () => {
    const { host, session } = await fixture();
    const t1 = host.abrirChat('A'), seal = session.capturarSesion();
    host.cerrarChat(); const t2 = host.abrirChat('A');
    assert.deepEqual(t1.context, t2.context);
    assert.equal(host.confirmarAcceso(t2, seal), true);
    const command = host.preguntar('nuevo'); const before = host.getSnapshot();
    assert.equal(event === 'success' ? host.confirmarAcceso(t1, seal) : host.invalidarTicket(t1, seal), false);
    assert.equal(host.getSnapshot(), before);
    assert.equal(host.respuesta(command, 'actual'), true); host.dispose();
  });
}
test('identidad de ticket y todos los campos del sello son obligatorios; rechazo sin efectos', async () => {
  const { host, session } = await fixture();
  const ticket = host.abrirChat('A'), seal = session.capturarSesion();
  for (const wrong of [{ ...seal, usuarioId: 'v' }, { ...seal, generation: seal.generation + 1 },
    { ...seal, tokenVersion: seal.tokenVersion + 1 }]) {
    assert.equal(host.invalidarTicket(ticket, wrong), false);
  }
  assert.equal(host.invalidarTicket({ ...ticket }, seal), false);
  assert.equal(host.invalidarTicket({ ...ticket, context: { ...ticket.context, proyectoId: 'B' } }, seal), false);
  assert.equal(host.confirmarAcceso(ticket, seal), true); host.dispose();
});
test('A-B-A sin cierre explícito no recupera identidad T1', async () => {
  const { host, session } = await fixture(); const seal = session.capturarSesion();
  const old = host.abrirChat('A'); host.abrirChat('B'); const fresh = host.abrirChat('A');
  const before = host.getSnapshot();
  assert.equal(host.invalidarTicket(old, seal), false); assert.equal(host.getSnapshot(), before);
  assert.equal(host.confirmarAcceso(fresh, seal), true); host.dispose();
});
test('logout/relogin mismo usuario rechaza sello antiguo incluso con ticket nuevo', async () => {
  const { host, session } = await fixture(); const seal = session.capturarSesion();
  const old = host.abrirChat('A'); await session.cerrarSesion(); await session.iniciarSesion('', '');
  const fresh = host.abrirChat('A'); const before = host.getSnapshot();
  assert.equal(host.invalidarTicket(old, seal), false);
  assert.equal(host.invalidarTicket(fresh, seal), false); assert.equal(host.getSnapshot(), before);
  assert.equal(host.confirmarAcceso(fresh, session.capturarSesion()), true); host.dispose();
});
test('cierres/revocación globales y dispose conservan invalidación incondicional previa', async () => {
  const { host, session } = await fixture(); const seal = session.capturarSesion();
  for (const close of [host.cerrarChat, host.notificarRevocacion, host.dispose]) {
    const ticket = host.abrirChat('A'); close(); const before = host.getSnapshot();
    assert.equal(host.invalidarTicket(ticket, seal), false); assert.equal(host.getSnapshot(), before);
    assert.equal(host.confirmarAcceso(ticket, seal), false);
  }
});
