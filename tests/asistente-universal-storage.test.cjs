const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');
const vm = require('node:vm');
function setup(hook = () => {}) {
  let raw = null, checkpoint = null, failSet = false;
  const exports = {};
  const code = ts.transpileModule(fs.readFileSync('src/lib/UniversalIntentStore.ts', 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText;
  vm.runInNewContext(code, { exports, Error, Number, Object, Array, JSON, TextEncoder });
  const port = { get: async () => { hook('get'); return raw; }, set: async value => { hook('beforeSet'); raw = value; if (failSet) throw Error('synthetic'); },
    remove: async () => { hook('beforeRemove'); raw = null; hook('afterRemove'); },
    getCheckpoint: async () => { hook('getCheckpoint'); return checkpoint; },
    setCheckpoint: async value => { hook('beforeCheckpoint'); checkpoint = value; hook('afterCheckpoint'); }, removeCheckpoint: async () => { checkpoint = null; } };
  return { store: new exports.UniversalIntentStore(port), raw: () => raw, checkpoint: () => checkpoint, fail: () => { failSet = true; } };
}
const key = '11111111-1111-4111-8111-111111111111';
const intent = { version: 1, usuarioId: 'user-a', clave: key, body: { pregunta: 'consulta', vista: { tipo: 'INICIO' } } };
test('guarda y recupera intención exacta solo para la misma cuenta', async () => {
  const f = setup(); await f.store.guardar(intent); assert.equal(JSON.stringify(await f.store.leer('user-a')), JSON.stringify(intent));
  await assert.rejects(f.store.leer('user-b'), e => e.motivo === 'otra_cuenta'); assert.ok(f.raw());
});
test('no sobrescribe ni borra intención de otra cuenta o clave', async () => {
  const f = setup(); await f.store.guardar(intent);
  await assert.rejects(f.store.guardar({ ...intent, usuarioId: 'user-b' }), e => e.motivo === 'otra_cuenta');
  await assert.rejects(f.store.resolver('user-a', 'otra'), e => e.motivo === 'pendiente'); assert.ok(f.raw());
  await f.store.resolver('user-a', key); assert.equal(f.raw(), null);
});
test('dos escrituras simultáneas no pierden intención', async () => {
  const f = setup(); const other = { ...intent, clave: '22222222-2222-4222-8222-222222222222' };
  const [a, b] = await Promise.allSettled([f.store.guardar(intent), f.store.guardar(other)]);
  assert.equal(a.status, 'fulfilled'); assert.equal(b.status, 'rejected'); assert.equal((await f.store.leer('user-a')).clave, key);
});
for (const pregunta of ['😀'.repeat(1000), '界'.repeat(2000), '\n'.repeat(1999) + 'a']) {
  test(`2000 unidades UTF-16 se conservan exactamente con metadatos (${pregunta.codePointAt(0)})`, async () => {
    const f = setup(), largo = { ...intent, body: { pregunta, vista: { tipo: 'PROYECTO', id: 'proyecto-sintetico' }, conversacionId: key, turnoAnterior: 7 } };
    assert.equal(pregunta.length, 2000); await f.store.guardar(largo);
    assert.equal(JSON.stringify(await f.store.leer('user-a')), JSON.stringify(largo));
    await assert.rejects(f.store.leer('user-b'), e => e.motivo === 'otra_cuenta');
    await f.store.guardar(largo); assert.equal((await f.store.leer('user-a')).clave, key);
  });
}
test('pregunta fuera del DTO y registro con metadatos excesivos fallan antes de escribir', async () => {
  const f = setup();
  await assert.rejects(f.store.guardar({ ...intent, body: { ...intent.body, pregunta: 'x'.repeat(2001) } }), e => e.motivo === 'invalido');
  await assert.rejects(f.store.guardar({ ...intent, usuarioId: 'u'.repeat(65536) }), e => e.motivo === 'demasiado_grande');
  assert.equal(f.raw(), null);
});
test('límite defensivo incluye todo el JSON y acepta 65536 bytes, rechaza 65537', async () => {
  const f = setup(); const template = { ...intent, usuarioId: 'u' };
  const size = Buffer.byteLength(JSON.stringify(template), 'utf8');
  const at = { ...template, usuarioId: 'u'.repeat(1 + 65536 - size) };
  assert.equal(Buffer.byteLength(JSON.stringify(at), 'utf8'), 65536); await f.store.guardar(at);
  assert.equal((await f.store.leer(at.usuarioId)).clave, key); await f.store.resolver(at.usuarioId, key);
  const over = { ...at, usuarioId: at.usuarioId + 'u' };
  assert.equal(Buffer.byteLength(JSON.stringify(over), 'utf8'), 65537);
  await assert.rejects(f.store.guardar(over), e => e.motivo === 'demasiado_grande'); assert.equal(f.raw(), null);
});
test('fallo incierto al guardar Unicode largo no se trata como éxito y conserva la intención', async () => {
  const f = setup(() => {}); const oversized = { ...intent, body: { ...intent.body, pregunta: '界'.repeat(2000) } };
  f.fail(); await assert.rejects(f.store.guardar(oversized), e => e.motivo === 'no_disponible');
  assert.equal((await f.store.leer('user-a')).body.pregunta, oversized.body.pregunta);
  await assert.rejects(f.store.guardar({ ...intent, usuarioId: 'user-b' }), e => e.motivo === 'otra_cuenta');
});
test('rechazo nativo antes de guardar Unicode largo no deja intención ni informa éxito', async () => {
  const f = setup(point => { if (point === 'beforeSet') throw Error('tamaño rechazado'); });
  const oversized = { ...intent, body: { ...intent.body, pregunta: '界'.repeat(2000) } };
  await assert.rejects(f.store.guardar(oversized), e => e.motivo === 'no_disponible'); assert.equal(f.raw(), null);
});
test('error incierto en escritura no autoriza asumir ausencia', async () => {
  const f = setup(); f.fail(); await assert.rejects(f.store.guardar(intent), e => e.motivo === 'no_disponible');
  assert.equal((await f.store.leer('user-a')).clave, key);
});
test('checkpoint se confirma antes de retirar intención y se aísla por cuenta', async () => {
  const f = setup(); await f.store.guardar(intent); await f.store.confirmar('user-a', key, key, 3);
  assert.equal(f.raw(), null); assert.equal((await f.store.leerCheckpoint('user-a')).turno, 3);
  await assert.rejects(f.store.leerCheckpoint('user-b'), e => e.motivo === 'otra_cuenta');
});
test('limpieza ajena explícita nunca borra intención ajena', async () => {
  const f = setup(); await f.store.guardar(intent); await f.store.confirmar('user-a', key, key, 3);
  await f.store.guardar(intent);
  await assert.rejects(f.store.limpiarCheckpointAjeno('user-b'), e => e.motivo === 'otra_cuenta');
  assert.ok(f.raw()); assert.ok(f.checkpoint());
  await f.store.resolver('user-a', key); await f.store.limpiarCheckpointAjeno('user-b'); assert.equal(f.checkpoint(), null);
});
test('limpieza propia verifica dueño y conversación, sin tocar intención', async () => {
  const f = setup(); await f.store.guardar(intent); await f.store.confirmar('user-a', key, key, 3); await f.store.guardar(intent);
  await assert.rejects(f.store.limpiarCheckpointPropio('user-b', key), e => e.motivo === 'otra_cuenta');
  await assert.rejects(f.store.limpiarCheckpointPropio('user-a', 'otra'), e => e.motivo === 'pendiente');
  await f.store.limpiarCheckpointPropio('user-a', key); assert.equal(f.checkpoint(), null); assert.ok(f.raw());
});
for (const point of ['get', 'getCheckpoint', 'beforeCheckpoint', 'afterCheckpoint', 'beforeRemove', 'afterRemove']) {
  test(`interrupción en ${point} conserva intención o checkpoint`, async () => {
    let armed = false, triggered = false;
    const f = setup(at => { if (armed && !triggered && at === point) { triggered = true; throw Error('corte sintético'); } });
    await f.store.guardar(intent); armed = true; await assert.rejects(f.store.confirmar('user-a', key, key, 3));
    assert.equal(triggered, true); assert.ok(f.raw() !== null || f.checkpoint() !== null);
    if (f.raw() === null) assert.equal((await f.store.leerCheckpoint('user-a')).conversacionId, key);
    await assert.rejects(f.store.leerCheckpoint('user-b').then(v => { if (v === null) throw Error('sin checkpoint'); }), e => e.motivo === 'otra_cuenta' || e.message === 'sin checkpoint');
  });
}
