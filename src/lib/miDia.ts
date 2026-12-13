/** No usa el fallback histórico de fechas: Mi día requiere la zona real resuelta. */
export function resolverZonaMiDia(): string | null {
  try {
    const zona = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (typeof zona !== 'string' || (zona !== 'UTC' && !zona.includes('/'))) return null;
    new Intl.DateTimeFormat('es', { timeZone: zona }).format(0);
    return zona;
  } catch { return null; }
}

export function fechaMiDia(fecha: string | null, zona: string): string {
  if (fecha === null) return 'Sin fecha';
  return new Intl.DateTimeFormat('es', { timeZone: zona, year: 'numeric', month: 'short',
    day: 'numeric', hour: '2-digit', minute: '2-digit' }).format(new Date(fecha));
}

export const gruposMiDia = { VENCIDAS: 'Vencidas', HOY: 'Para hoy', PROXIMAS: 'Próximas' } as const;
export const prioridadesMiDia = { BAJA: 'Baja', MEDIA: 'Media', ALTA: 'Alta', URGENTE: 'Urgente' } as const;
