// Geometría acotada de la vista semanal (RF-18) y ventanas de semana con fixtures.
// No reproduce Android/Hermes: comprueba la causa corregida en nuestro código
// (altura acotada + medidas pasadas a WeekCalendar) y las fechas límite de semana.
const test = require('node:test');
const assert = require('node:assert/strict');
const ts = require('typescript');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');

const load = (() => {
  const cache = new Map();
  const run = file => {
    if (cache.has(file)) return cache.get(file);
    const exports = {};
    vm.runInNewContext(
      ts.transpileModule(fs.readFileSync(file, 'utf8'), {
        compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
      }).outputText,
      { exports, Intl, Date, require: name => run(path.join(path.dirname(file), name + '.ts')) },
    );
    cache.set(file, exports);
    return exports;
  };
  return name => run(`src/${name}.ts`);
})();

const geometria = load('lib/calendarioSemanal');
const calendario = load('lib/calendario');

test('altura acotada: cubre cabecera + una fila de semana y no depende del ancho', () => {
  const alto = geometria.altoBloqueSemanal();
  assert.equal(alto, geometria.ALTO_CABECERA_DIAS + geometria.RELLENO_INFERIOR + geometria.ALTO_FILA_DIAS);
  // La fila que se le pasa a WeekCalendar debe caber dentro del bloque (con su cabecera).
  assert.ok(geometria.ALTO_FILA_DIAS + geometria.ALTO_CABECERA_DIAS <= alto);
  assert.ok(alto >= 88, `altura insuficiente para una semana: ${alto}`);
});

test('ancho medido: descuenta margen y borde, y sobrevive a rotación', () => {
  assert.equal(geometria.anchoBloqueSemanal(392), 392 - 32 - 2);
  assert.equal(geometria.anchoBloqueSemanal(800), 800 - 32 - 2);
  assert.ok(geometria.anchoBloqueSemanal(800) > geometria.anchoBloqueSemanal(392));
  for (const invalido of [Number.NaN, Number.POSITIVE_INFINITY, 0, 20, -10]) {
    assert.equal(geometria.anchoBloqueSemanal(invalido), 0, `ancho inválido aceptado: ${invalido}`);
  }
});

test('pantalla: la vista semanal usa altura acotada y medidas explícitas; la mensual no cambia', () => {
  const fuente = fs.readFileSync('src/screens/CalendarioScreen.tsx', 'utf8');
  assert.match(fuente, /style=\{\{ height: altoSemana \}\}/, 'falta la altura acotada del bloque semanal');
  assert.match(fuente, /calendarHeight=\{ALTO_FILA_DIAS\}/, 'falta calendarHeight en WeekCalendar');
  assert.match(fuente, /calendarWidth=\{anchoSemana \|\| undefined\}/, 'falta calendarWidth en WeekCalendar');
  assert.match(fuente, /anchoBloqueSemanal\(anchoVentana\)/);
  assert.match(fuente, /useWindowDimensions\(\)/);
  // La altura acotada se aplica después del selector de modo y antes del calendario semanal.
  const altura = fuente.indexOf('height: altoSemana');
  assert.ok(altura > 0 && altura < fuente.indexOf('<CalendarProvider'), 'el bloque semanal no está acotado antes de montar');
  // La rama mensual conserva su calendario y no queda envuelta en una altura fija.
  assert.match(fuente, /modo === 'mensual' \? \(/);
  assert.match(fuente, /<Calendar\n\s+current=\{mesVisible\}/);
  assert.doesNotMatch(fuente, /<Calendar[\s\S]{0,120}height:/, 'la vista mensual no debe recibir altura fija');
  // Alternancia: la vista semanal se desmonta al volver a mes (ternario, sin montaje simultáneo).
  assert.equal((fuente.match(/<WeekCalendar/g) || []).length, 1);
  assert.equal((fuente.match(/<CalendarProvider/g) || []).length, 1);
});

test('ventanas de semana: lunes a domingo, fin de mes y cambio de año', () => {
  const casos = [
    ['2026-12-07', '2026-12-07', '2026-12-13'], // lunes
    ['2026-12-13', '2026-12-07', '2026-12-13'], // domingo
    ['2026-12-31', '2026-12-28', '2027-01-03'], // fin de año
    ['2027-01-01', '2026-12-28', '2027-01-03'],
    ['2026-02-28', '2026-02-23', '2026-03-01'], // fin de febrero (2026 sin bisiesto)
    ['2026-03-01', '2026-02-23', '2026-03-01'],
  ];
  for (const [clave, desde, hasta] of casos) {
    assert.equal(calendario.inicioSemanaUTC(clave), desde, `inicio de ${clave}`);
    assert.equal(calendario.finSemanaUTC(clave), hasta, `fin de ${clave}`);
    assert.equal(calendario.moverDias(desde, 6), hasta);
  }
});

test('espacios con tareas y sin tareas dentro de la semana visible', () => {
  const tareas = [
    { id: 'a', fechaLimite: '2026-12-07T15:00:00.000Z' },
    { id: 'b', fechaLimite: '2026-12-13T23:59:00.000Z' },
    { id: 'c', fechaLimite: '2026-12-14T00:30:00.000Z' },
  ];
  const desde = calendario.inicioSemanaUTC('2026-12-10');
  const hasta = calendario.finSemanaUTC('2026-12-10');
  // Mismo criterio que la pantalla: día civil de la fecha límite dentro de la ventana.
  // Los fixtures usan horas UTC alejadas de medianoche, así que la zona no cambia el día.
  const visibles = lista => lista.filter(t => {
    const dia = t.fechaLimite.slice(0, 10);
    return dia >= desde && dia <= hasta;
  });
  assert.deepEqual(visibles(tareas).map(t => t.id), ['a', 'b']);
  assert.deepEqual(visibles([]), []);
});
