import { formatFechaHora } from './fechas';

/** Las fechas-hora del contrato conservan también su hora local. */
export function formatFechaLimite(iso: string): string {
  return formatFechaHora(iso);
}

/** "17 nov 2026" completo, para detalles. */
export function formatFechaCorta(iso: string): string {
  return formatFechaHora(iso);
}
