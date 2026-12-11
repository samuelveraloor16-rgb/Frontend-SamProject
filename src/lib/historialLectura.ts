import { infiniteQueryOptions } from '@tanstack/react-query';
import { listarHistorial, CAMPOS_HISTORIAL, type RegistroHistorial, type RecursoHistorial } from '../api/historial';
import { ApiRequestError } from '../api/client';

export const historialKey = (r: RecursoHistorial, sesion: string) => ['historial', r.tipo, r.id, sesion] as const;
export const historialDenegado = (e: unknown) => e instanceof ApiRequestError && [401, 403, 404].includes(e.statusCode);
export function historialLecturaOptions(recurso: RecursoHistorial, sesion: string, vigente: () => boolean, perderAcceso?: () => void) {
  return infiniteQueryOptions({
    queryKey: historialKey(recurso, sesion), initialPageParam: null as string | null,
    queryFn: async ({ pageParam, signal }) => {
      const comprobar = () => { if (!vigente()) throw new ApiRequestError(0, 'SessionChanged', ['La sesión cambió.']); };
      comprobar();
      try {
        const pagina = await listarHistorial(recurso, pageParam, signal);
        comprobar();
        return pagina;
      } catch (error) {
        if (!signal.aborted && vigente() && historialDenegado(error)) perderAcceso?.();
        throw error;
      }
    },
    getNextPageParam: pagina => pagina.meta.siguienteCursor ?? undefined,
    retry: false, staleTime: 0, gcTime: 0, refetchOnMount: 'always',
  });
}
const ESTADOS = { PENDIENTE: 'Pendiente', EN_CURSO: 'En curso', HECHA: 'Hecha' };
const ACCIONES = {
  CREADO: 'Creación', EDITADO: 'Edición', ESTADO_CAMBIADO: 'Cambio de estado', MOVIDO: 'Movimiento a otro proyecto',
  ARCHIVADO: 'Archivado', DESARCHIVADO: 'Desarchivado', ELIMINADO: 'Eliminación',
  ADJUNTO_ACEPTADO: 'Adjunto recibido', ADJUNTO_LISTO: 'Adjunto disponible',
  ADJUNTO_ELIMINACION_SOLICITADA: 'Eliminación de adjunto solicitada', ADJUNTO_ELIMINADO_FISICAMENTE: 'Adjunto eliminado',
};
/** Única proyección visible: etiquetas fijas y enums, nunca IDs ni texto libre. */
export function presentarRegistro(r: RegistroHistorial) {
  return {
    titulo: `${{ PROYECTO: 'Proyecto', TAREA: 'Tarea', ADJUNTO: 'Adjunto' }[r.entidad]}: ${ACCIONES[r.accion]}`,
    actor: r.actor.tipo === 'SISTEMA' ? 'Sistema' : r.actor.id === null ? 'Usuario no disponible' : 'Usuario',
    detalle: r.accion === 'ESTADO_CAMBIADO' ? `${ESTADOS[r.detalle.estadoAnterior]} → ${ESTADOS[r.detalle.estadoNuevo]}`
      : r.accion === 'EDITADO' ? `Campos modificados: ${r.detalle.changedFields.map(c => CAMPOS_HISTORIAL[c]).join(', ')}` : null,
  };
}
export function mensajeHistorial(e: unknown): string {
  if (historialDenegado(e)) return 'Este historial ya no está disponible o no tienes acceso.';
  if (e instanceof ApiRequestError && e.statusCode === 400) return 'La lectura del historial venció o ya no es válida. Actualiza para empezar de nuevo.';
  if (e instanceof ApiRequestError && e.statusCode === 503) return 'El historial no está disponible por el momento. Puedes seguir usando el resto de la aplicación.';
  if (e instanceof ApiRequestError && e.statusCode === 429) return 'Demasiadas consultas. Espera un momento y reintenta.';
  return 'No se pudo cargar el historial. Revisa tu conexión y reintenta.';
}
