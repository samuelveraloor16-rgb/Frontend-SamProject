import type { QueryClient } from '@tanstack/react-query';
import { ApiRequestError } from '../api/client';
import type { SelloSesion } from '../auth/SessionController';

export const miembrosEspacioKey = (id: string, s: SelloSesion) =>
  ['miembros-espacio', id, s.usuarioId, s.generation, s.tokenVersion] as const;

/** Solo recibe un total global acreditado por Backend, nunca cuenta páginas. */
export function puedeCederAdministracion(totalAdministradores?: number): boolean {
  return Number.isSafeInteger(totalAdministradores) && (totalAdministradores ?? 0) >= 2;
}

export function avisoAdministracion(totalAdministradores?: number): string {
  return totalAdministradores === 1
    ? 'Eres el único administrador. Primero asigna el rol de administrador a otra persona antes de cambiar tu rol o abandonar el espacio.'
    : 'No se ha podido confirmar el total de administradores. Actualiza los miembros antes de cambiar o retirar un administrador. El servidor siempre protege al último administrador.';
}

export function mensajeMiembros(error: unknown): string {
  const status = error instanceof ApiRequestError ? error.statusCode : 0;
  if (status === 401) return 'Tu sesión terminó. Inicia sesión de nuevo.';
  if (status === 403) return 'Ya no tienes permiso para gestionar miembros. Actualiza para comprobar tu rol.';
  if (status === 404) return 'El espacio o la persona ya no están disponibles para tu cuenta. Actualiza para comprobarlo.';
  if (status === 409) return 'Debe quedar al menos un administrador en el espacio. Da el rol de administrador a otra persona antes de continuar.';
  if (status === 400) return 'No se permite esta acción en este espacio. No puedes salir ni quitar miembros de tu espacio personal.';
  if (status === 429) return 'Demasiados intentos. Espera antes de volver a intentarlo.';
  return 'No se pudo confirmar el resultado. Actualiza para comprobarlo antes de volver a intentarlo.';
}

/** No modifica totales ni deduce el último administrador de una página parcial. */
export async function refrescarTrasMiembro(client: QueryClient, id: string, vigente: () => boolean, salida = false) {
  // Bajas propias: purga conservadora de recursos privados de esta sesión. Los de
  // otros espacios se recargarán; evita conservar descendientes sin espacioId.
  const privadas = ['miembros-espacio', 'espacio', 'proyectos', 'proyecto', 'proyecto-bandeja',
    'tarea', 'tareas', 'calendario', 'bandeja-total', 'progreso',
    'etiquetas', 'comentarios', 'miembros-mencionables'];
  const keys = salida ? privadas.map(k => [k]) : [['miembros-espacio', id], ['espacio', id], ['proyectos', id], ['proyecto']];
  for (const key of keys) {
    if (!vigente()) return;
    await client.cancelQueries({ queryKey: key });
    if (!vigente()) return;
    if (salida) client.removeQueries({ queryKey: key });
    else await client.invalidateQueries({ queryKey: key });
  }
  if (!vigente()) return;
  await client.cancelQueries({ queryKey: ['espacios'] });
  if (!vigente()) return;
  if (salida) await client.resetQueries({ queryKey: ['espacios'] });
  else await client.invalidateQueries({ queryKey: ['espacios'] });
  if (!vigente()) return;
  await client.invalidateQueries({ queryKey: ['invitaciones'] });
}

type Estado = Readonly<{ pendiente: boolean; mensaje: string }>;
/** Cerrojo síncrono. La sesión y la vista son guardas independientes. */
export class OperacionMiembro {
  private estado: Estado = { pendiente: false, mensaje: '' };
  private listeners = new Set<() => void>();
  getSnapshot = () => this.estado;
  subscribe = (fn: () => void) => { this.listeners.add(fn); return () => { this.listeners.delete(fn); }; };
  private update(value: Estado) { this.estado = value; this.listeners.forEach(fn => fn()); }
  async ejecutar(run: () => Promise<unknown>, sesion: () => boolean, vista: () => boolean,
    despues: () => Promise<void>, fallo: (error: unknown) => Promise<void>, exito: string) {
    if (this.estado.pendiente || !sesion() || !vista()) return;
    this.update({ pendiente: true, mensaje: '' });
    try {
      await run();
      if (!sesion()) return;
      try { await despues(); } catch { /* Escritura confirmada, no repetir por fallo de lectura. */ }
      if (sesion() && vista()) this.update({ pendiente: false, mensaje: exito });
    } catch (error) {
      if (!sesion()) return;
      try { await fallo(error); } catch { /* No reintentar escrituras automáticamente. */ }
      if (sesion() && vista()) this.update({ pendiente: false, mensaje: mensajeMiembros(error) });
    } finally {
      // Si la vista dejó de estar vigente no anuncia un resultado tardío.
      if (this.estado.pendiente) this.update({ pendiente: false, mensaje: '' });
    }
  }
}
