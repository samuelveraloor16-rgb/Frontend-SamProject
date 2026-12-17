const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');

const ui = fs.readFileSync('src/components/AdjuntosSection.tsx', 'utf8');
const api = fs.readFileSync('src/api/adjuntos.ts', 'utf8');
const transfer = fs.readFileSync('src/api/adjuntosTransferencia.ts', 'utf8');
const task = fs.readFileSync('src/screens/TareaDetalleScreen.tsx', 'utf8');

test('activa el wiring existente en tareas y subtareas sin feature gate', () => {
  assert.match(task, /<AdjuntosSection[^>]+tareaId=\{tareaId\}/);
  assert.match(task, /rolActual=\{rolActual\}/);
  assert.match(task, /archivado=\{proyecto\?\.archivado === true\}/);
  assert.doesNotMatch(ui, /aún no están disponibles|FEATURE|featureGate/);
  assert.match(ui, /seleccionarIntencionAdjunto\(tareaId, contexto\(\)\)/);
  assert.match(ui, /prepararDescargaAdjunto\(a, contexto\(\)\)/);
  assert.match(ui, /crearIntencionEliminarAdjunto\(a\.id, uuid\.v4\(\)\)/);
});

test('presenta los tres estados y solo permite abrir LISTO', () => {
  assert.match(api, /'ANALIZANDO', 'LISTO', 'RECHAZADO'/);
  assert.match(ui, /ANALIZANDO: 'En análisis', LISTO: 'Listo', RECHAZADO: 'Rechazado'/);
  assert.match(ui, /a\.estado === 'LISTO' \? <Pressable/);
  assert.match(ui, /if \(ocupado \|\| a\.estado !== 'LISTO'\) return/);
});

test('el borrado exige confirmación y refresca solo tras recibir 202', () => {
  assert.match(ui, /Alert\.alert\('¿Eliminar adjunto\?'/);
  const accepted = ui.indexOf('await enviar(contexto())');
  const refreshed = ui.indexOf('await refrescar()', accepted);
  assert.ok(accepted >= 0 && refreshed > accepted);
  assert.match(transfer, /\}, 202\)/);
  assert.match(transfer, /v\.estado !== 'ELIMINACION_PENDIENTE'/);
});

test('conserva literales de error del backend y limpia el temporal privado', () => {
  assert.match(transfer, /new ApiRequestError\(response\.status[^\n]+mensajes\)/);
  assert.match(ui, /textoDeErrorSeguro\(e\.mensajes\.join/);
  assert.match(ui, /finally \{ temporal\?\.limpiar\(\); setOcupado\(null\); \}/);
  assert.doesNotMatch(ui, /file:\/\/|Paths\.|downloadURL|storageKey/);
});
