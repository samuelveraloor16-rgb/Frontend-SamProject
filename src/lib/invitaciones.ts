import type { QueryClient } from '@tanstack/react-query';
import type { SelloSesion } from '../auth/SessionController';
import { ApiRequestError } from '../api/client';

export const invitacionesKey = (s: SelloSesion) => ['invitaciones', s.usuarioId, s.generation, s.tokenVersion] as const;
export function mensajeInvitacion(error: unknown, emision = false): string {
  const status = error instanceof ApiRequestError ? error.statusCode : 0;
  if (status === 401) return 'Tu sesión terminó. Inicia sesión de nuevo.';
  if (status === 403) return 'No tienes permiso para realizar esta acción. Actualiza el espacio para comprobar tu rol.';
  if (status === 404) return 'La invitación o el espacio ya no están disponibles. Actualiza la lista.';
  if (status === 409) return 'La invitación cambió o ya existe una invitación pendiente o membresía. Actualiza antes de continuar.';
  if (status === 400) return emision ? 'Comprueba el correo de una cuenta ya registrada y el rol seleccionado.' : 'No se pudo resolver esta invitación. Actualiza la lista.';
  if (status === 429) return 'Demasiados intentos. Espera antes de volver a intentarlo.';
  return 'No se pudo confirmar el resultado. Actualiza para comprobarlo antes de intentarlo otra vez.';
}
export async function refrescarTrasInvitacion(client: QueryClient, sello: SelloSesion,
  vigente: () => boolean, espacioId?: string): Promise<void> {
  const keys: readonly unknown[][] = [[...invitacionesKey(sello)],
    ...(espacioId ? [['espacios'], ['espacio', espacioId], ['proyectos', espacioId]] : [])];
  for (const key of keys) {
    if (!vigente()) return;
    await client.cancelQueries({ queryKey: key });
    if (!vigente()) return;
    await client.invalidateQueries({ queryKey: key });
  }
}
type Estado = Readonly<{ pendiente: boolean; mensaje: string; exito: boolean }>;
/** Cerrojo síncrono y callbacks ligados a cuenta + montaje; ninguna escritura se repite sola. */
export class OperacionInvitacion {
  private estado: Estado = { pendiente: false, mensaje: '', exito: false };
  private listeners = new Set<() => void>();
  private activa = true;
  private generacion = 0;
  constructor(private vigente: () => boolean) {}
  getSnapshot = () => this.estado;
  subscribe = (fn: () => void) => { this.listeners.add(fn); return () => { this.listeners.delete(fn); }; };
  activar = () => { this.activa = true; this.generacion++; this.estado = { pendiente: false, mensaje: '', exito: false }; };
  cancelar = () => { this.activa = false; this.generacion++; };
  limpiarMensaje = () => { if (!this.estado.pendiente) this.update({ ...this.estado, mensaje: '', exito: false }); };
  private update(value: Estado) { if (this.activa && this.vigente()) { this.estado = value; this.listeners.forEach(fn => fn()); } }
  async ejecutar<T>(run: () => Promise<T>, despues: (result: T) => Promise<void>, mensaje: string,
    onError: () => Promise<void>, emision = false): Promise<boolean> {
    if (!this.activa || !this.vigente() || this.estado.pendiente) return false;
    const generacion = this.generacion;
    const actual = () => this.activa && generacion === this.generacion && this.vigente();
    this.update({ pendiente: true, mensaje: '', exito: false });
    try {
      const result = await run();
      if (!actual()) return false;
      try { await despues(result); } catch { /* Escritura confirmada: no repetir por un fallo de lectura. */ }
      if (!actual()) return false;
      this.update({ pendiente: false, mensaje, exito: true }); return true;
    } catch (error) {
      if (!actual()) return false;
      try { await onError(); } catch { /* El mensaje conserva incertidumbre. */ }
      if (actual()) this.update({ pendiente: false, mensaje: mensajeInvitacion(error, emision), exito: false }); return false;
    }
  }
}
