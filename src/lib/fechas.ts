/** Presentación civil separada de instantes API. No modifica reglas de vencimiento. */
export const ZONA_PREDETERMINADA = 'America/Guayaquil';

export function zonaDispositivo(): string {
  try {
    const zona = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (zona) { new Intl.DateTimeFormat('es', { timeZone: zona }); return zona; }
  } catch { /* Zona explícita de respaldo, nunca un offset manual. */ }
  return ZONA_PREDETERMINADA;
}

export function esFechaCivil(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const d = new Date(`${value}T00:00:00.000Z`);
  return Number.isFinite(d.getTime()) && d.toISOString().slice(0, 10) === value;
}

/** Rechaza fecha-hora sin zona: no se puede inferir su instante. */
export function parseInstante(value: unknown): Date | null {
  if (typeof value !== 'string') return null;
  const m = /^(\d{4}-\d{2}-\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.\d{1,3})?(Z|[+-]\d{2}:\d{2})$/.exec(value);
  if (!m || !esFechaCivil(m[1]) || +m[2] > 23 || +m[3] > 59 || +m[4] > 59) return null;
  const date = new Date(value);
  return Number.isFinite(date.getTime()) ? date : null;
}

function partes(date: Date, zona: string) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: zona, year: 'numeric', month: '2-digit',
    day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' }).formatToParts(date);
}
export function claveDia(value: unknown, zona = zonaDispositivo()): string | null {
  if (esFechaCivil(value)) return value;
  const date = parseInstante(value);
  if (!date) return null;
  const p = partes(date, zona), get = (type: string) => p.find(x => x.type === type)?.value;
  return `${get('year')}-${get('month')}-${get('day')}`;
}
export function formatFechaHora(value: unknown, zona = zonaDispositivo()): string {
  const civil = esFechaCivil(value);
  const date = civil ? new Date(`${value}T00:00:00.000Z`) : parseInstante(value);
  if (!date) return 'Fecha no disponible';
  return new Intl.DateTimeFormat('es-ES', { timeZone: civil ? 'UTC' : zona, day: 'numeric', month: 'short',
    year: 'numeric', ...(!civil ? { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' as const } : {}) }).format(date);
}

/** Día elegido → comienzo de ese día en la zona actual → ISO UTC.
 * Verifica roundtrip (también DST); un comienzo inexistente no se normaliza a otro día/hora. */
export function inicioDiaAIso(value: string, zona = zonaDispositivo()): string | null {
  if (!esFechaCivil(value)) return null;
  const target = Date.parse(`${value}T00:00:00.000Z`);
  let epoch = target;
  for (let i = 0; i < 4; i++) {
    const p = partes(new Date(epoch), zona), get = (type: string) => +(p.find(x => x.type === type)?.value ?? NaN);
    const civilEpoch = Date.UTC(get('year'), get('month') - 1, get('day'), get('hour'), get('minute'), get('second'));
    if (civilEpoch === target) return new Date(epoch).toISOString();
    epoch += target - civilEpoch;
  }
  return null;
}
