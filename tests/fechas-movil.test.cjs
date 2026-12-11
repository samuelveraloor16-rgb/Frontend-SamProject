// Utils productivas; instantes fixtures, sin API, cuentas ni notificaciones reales.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const ts = require('typescript');
function loader(intl = Intl) {
  const cache = new Map();
  const load = file => {
    if (cache.has(file)) return cache.get(file);
    const exports = {};
    vm.runInNewContext(ts.transpileModule(fs.readFileSync(file, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText,
      { exports, Intl: intl, Date, require: name => load(path.join(path.dirname(file), name + '.ts')) });
    cache.set(file, exports); return exports;
  }; return load;
}
const load = loader(), f = load('src/lib/fechas.ts');
for (const zona of ['America/Guayaquil', 'UTC', 'Europe/Madrid']) {
  test(`mismo epoch, offset y Z equivalentes en ${zona}; hora natural sin segundos`, () => {
    const a = '2026-12-11T02:30:00.000Z', b = '2026-12-10T21:30:00-05:00';
    assert.equal(f.parseInstante(a).getTime(), f.parseInstante(b).getTime());
    assert.equal(f.formatFechaHora(a, zona), f.formatFechaHora(b, zona));
    assert.equal(f.claveDia(a, zona), zona === 'America/Guayaquil' ? '2026-12-10' : '2026-12-11');
    assert.doesNotMatch(f.formatFechaHora(a, zona), /\d{2}:\d{2}:\d{2}/);
  });
  test(`date-only conserva día, sin hora ni conversión a víspera ${zona}`, () => {
    assert.equal(f.claveDia('2026-12-11', zona), '2026-12-11');
    assert.match(f.formatFechaHora('2026-12-11', zona), /11 dic/);
    assert.doesNotMatch(f.formatFechaHora('2026-12-11', zona), /:/);
  });
  for (const day of ['2026-03-29', '2026-10-25', '2026-12-11']) test(`entrada roundtrip ${day}/${zona}`, () => {
    const iso = f.inicioDiaAIso(day, zona);
    assert.ok(iso.endsWith('Z')); assert.equal(f.claveDia(iso, zona), day);
    assert.match(f.formatFechaHora(iso, zona), /00:00/);
  });
}
test('DST Madrid no usa desplazamiento fijo ni doble conversión', () => {
  assert.equal(f.inicioDiaAIso('2026-03-29', 'Europe/Madrid'), '2026-03-28T23:00:00.000Z');
  assert.equal(f.inicioDiaAIso('2026-03-30', 'Europe/Madrid'), '2026-03-29T22:00:00.000Z');
  assert.equal(f.inicioDiaAIso('2026-10-25', 'Europe/Madrid'), '2026-10-24T22:00:00.000Z');
  assert.equal(f.inicioDiaAIso('2026-10-26', 'Europe/Madrid'), '2026-10-25T23:00:00.000Z');
  assert.match(f.formatFechaHora('2026-03-29T00:30:00Z', 'Europe/Madrid'), /01:30/);
  assert.match(f.formatFechaHora('2026-03-29T01:30:00Z', 'Europe/Madrid'), /03:30/);
});
for (const input of [null, undefined, '', 'bad', '2026-02-30T00:00:00Z', '2026-12-10T12:30:00', '2026-12-10T24:00:00Z', '2026-12-10T12:30:00+99:00']) {
  test(`inválida/ambigua ${input} no recibe Z ni hora inventada`, () => {
    assert.equal(f.parseInstante(input), null); assert.equal(f.claveDia(input), null);
    assert.equal(f.formatFechaHora(input), 'Fecha no disponible');
  });
}
test('fallback IANA explícito cuando dispositivo no informa zona', () => {
  function Fmt(locale, options) { return options ? new Intl.DateTimeFormat(locale, options) : { resolvedOptions: () => ({}) }; }
  const fallback = loader({ DateTimeFormat: Fmt })('src/lib/fechas.ts');
  assert.equal(fallback.zonaDispositivo(), 'America/Guayaquil');
  assert.equal(fallback.claveDia('2026-12-11T02:00:00Z'), '2026-12-10');
});
test('entrada API y display comparten zona; editar otros campos no manda nueva fecha', () => {
  const entry = load('src/lib/fechaEntrada.ts'), format = load('src/lib/format.ts');
  const iso = entry.entradaAIso('2026-03-29'); assert.equal(entry.isoAEntrada(iso), '2026-03-29');
  assert.equal(entry.entradaAIso('2026-02-30'), null);
  assert.equal(entry.isoAEntrada('2026-12-10T00:00:00'), '');
  assert.equal(format.formatFechaLimite(iso), format.formatFechaCorta(iso));
  const detail = fs.readFileSync('src/screens/TareaDetalleScreen.tsx', 'utf8');
  assert.match(detail, /fechaLimite\.trim\(\) !== fechaOriginal/);
});
test('invitaciones recibidas/enviadas, tareas/subtareas y avisos usan presentación compartida', () => {
  const invite = fs.readFileSync('src/screens/InvitacionesScreen.tsx', 'utf8');
  assert.match(invite, /formatFechaHora\(inv.expiraEn\)/); assert.doesNotMatch(invite, /toLocaleString/);
  assert.match(fs.readFileSync('src/screens/NotificacionesScreen.tsx', 'utf8'), /formatFechaHora\(aviso.creadoEn\)/);
  assert.match(fs.readFileSync('src/screens/TareaDetalleScreen.tsx', 'utf8'), /formatFechaCorta\(sub.fechaLimite\)/);
});
test('calendario agrupa mismo instante local y consulta bordes UTC sin recalcular vencida', () => {
  const cal = fs.readFileSync('src/screens/CalendarioScreen.tsx', 'utf8');
  assert.match(cal, /claveDia\(tarea.fechaLimite, zona\)/);
  assert.match(cal, /moverDias\(desde, -1\)/); assert.match(cal, /moverDias\(hasta, 1\)/);
  assert.match(cal, /if \(tarea.vencida\)/); assert.doesNotMatch(cal, /fechaLimite.slice/);
  const calendario = load('src/lib/calendario.ts');
  for (const zona of ['America/Guayaquil', 'UTC', 'Europe/Madrid']) {
    const desde = '2026-03-01', hasta = '2026-03-31';
    const start = calendario.moverDias(desde, -1), end = calendario.moverDias(hasta, 1);
    for (const civil of [desde, hasta]) {
      const instant = f.inicioDiaAIso(civil, zona);
      assert.ok(instant.slice(0, 10) >= start && instant.slice(0, 10) <= end);
      assert.equal(f.claveDia(instant, zona), civil);
      assert.match(f.formatFechaHora(instant, zona), /00:00/);
    }
  }
});
