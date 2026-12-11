import { claveDia, inicioDiaAIso } from './fechas';

/** Instante ISO → día en la zona del dispositivo; date-only conserva su día. */
export function isoAEntrada(iso: string): string {
  return claveDia(iso) ?? '';
}

/** Día elegido → inicio local expresado como ISO UTC. null si no es válido. */
export function entradaAIso(input: string): string | null {
  return inicioDiaAIso(input.trim());
}
