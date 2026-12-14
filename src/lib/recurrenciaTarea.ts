import type { FrecuenciaTarea, RecurrenciaTarea, Tarea } from '../api/types';
import { resolverZonaMiDia } from './miDia';

export const frecuenciasTarea: Record<FrecuenciaTarea, string> = {
  NO_REPETIR: 'No repetir', DIARIA: 'Diariamente', SEMANAL: 'Semanalmente', MENSUAL: 'Mensualmente',
};
export const avisoProximaTarea = 'Para detener próximas repeticiones, desactiva la repetición en la siguiente tarea pendiente';
export type SeleccionRecurrencia = { frecuencia: FrecuenciaTarea; zonaHoraria?: string | null };
export const zonaDispositivoRecurrencia = resolverZonaMiDia;

/** Sólo intención explícita. No calcula fechas ni envía metadata de anclas. */
export function prepararRecurrencia(original: RecurrenciaTarea | undefined, seleccion: SeleccionRecurrencia,
  fechaEfectiva: string | null, esSubtarea = false): {
    campos: { recurrencia?: FrecuenciaTarea; zonaHoraria?: string }; error: string | null;
  } {
  if (esSubtarea) return { campos: {}, error: null };
  const anterior = original?.frecuencia ?? 'NO_REPETIR';
  const cambio = seleccion.frecuencia !== anterior;
  if (seleccion.frecuencia === 'NO_REPETIR') return { campos: cambio ? { recurrencia: 'NO_REPETIR' } : {}, error: null };
  if (!fechaEfectiva || !/T.*(?:Z|[+-]\d{2}:\d{2})$/.test(fechaEfectiva) || !Number.isFinite(Date.parse(fechaEfectiva))) {
    return { campos: {}, error: 'Elige una fecha límite para repetir. Para quitarla, selecciona No repetir y guarda ambos cambios.' };
  }
  if (!cambio) return { campos: {}, error: null };
  const zona = seleccion.zonaHoraria;
  try {
    if (!zona || zona.length > 100 || (zona !== 'UTC' && !zona.includes('/'))) throw new Error();
    new Intl.DateTimeFormat('es', { timeZone: zona }).format(0);
  } catch { return { campos: {}, error: 'No se pudo obtener la zona horaria del dispositivo. Revisa sus ajustes y vuelve a elegir la repetición.' }; }
  return { campos: { recurrencia: seleccion.frecuencia, zonaHoraria: zona }, error: null };
}

/** Un servidor anterior puede ignorar extensiones: nunca anunciar un guardado no confirmado. */
export function verificarRecurrenciaGuardada(input: { recurrencia?: FrecuenciaTarea; zonaHoraria?: string }, tarea: Tarea): void {
  if (input.recurrencia === undefined) return;
  if (tarea.recurrencia?.frecuencia !== input.recurrencia ||
    (input.zonaHoraria !== undefined && tarea.recurrencia?.zonaHoraria !== input.zonaHoraria)) {
    throw new Error('No se pudo confirmar la repetición. Actualiza la tarea antes de intentarlo otra vez.');
  }
}
