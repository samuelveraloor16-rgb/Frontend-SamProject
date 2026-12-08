/**
 * Conversión entre la fecha ISO del contrato y el campo «AAAA-MM-DD» de los
 * formularios de tarea. Semántica idéntica a la usada por el detalle de tarea
 * (fecha UTC, coherente con `formatFechaLimite`). No se añaden selectores nativos.
 */

/** ISO → «YYYY-MM-DD» (fecha UTC, coherente con formatFechaLimite). */
export function isoAEntrada(iso: string): string {
  return iso.slice(0, 10);
}

/** «YYYY-MM-DD» → ISO UTC. null si el formato o la fecha no son válidos. */
export function entradaAIso(input: string): string | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(input.trim());
  if (!m) return null;
  const anio = Number(m[1]);
  const mes = Number(m[2]);
  const dia = Number(m[3]);
  const fecha = new Date(Date.UTC(anio, mes - 1, dia));
  if (
    Number.isNaN(fecha.getTime()) ||
    fecha.getUTCFullYear() !== anio ||
    fecha.getUTCMonth() !== mes - 1 ||
    fecha.getUTCDate() !== dia
  ) {
    return null;
  }
  return fecha.toISOString();
}
