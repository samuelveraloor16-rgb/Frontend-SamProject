import { infiniteQueryOptions } from '@tanstack/react-query';
import { listarAdjuntos } from '../api/adjuntos';
import { ApiRequestError } from '../api/client';

export const adjuntosKey = (tareaId: string, sesion: string) => ['adjuntos', tareaId, sesion] as const;
export const adjuntosDenegados = (e: unknown) => e instanceof ApiRequestError && [401, 403, 404].includes(e.statusCode);
export function adjuntosLecturaOptions(tareaId: string, sesion: string, vigente: () => boolean, denegar: () => void) {
  return infiniteQueryOptions({
    queryKey: adjuntosKey(tareaId, sesion), initialPageParam: null as string | null,
    queryFn: async ({ pageParam, signal }) => {
      const comprobar = () => { if (signal.aborted || !vigente()) throw new ApiRequestError(0, 'SessionChanged', ['La consulta ya no está vigente.']); };
      comprobar();
      try { const p = await listarAdjuntos(tareaId, pageParam, signal); comprobar(); return p; }
      catch (e) { if (!signal.aborted && vigente() && adjuntosDenegados(e)) denegar(); throw e; }
    },
    getNextPageParam: p => p.meta.siguienteCursor ?? undefined,
    retry: false, staleTime: 0, gcTime: 0, refetchOnMount: 'always',
  });
}
export function mensajeAdjuntos(e: unknown) {
  if (adjuntosDenegados(e)) return 'No se pueden consultar los adjuntos de esta tarea o ya no tienes acceso.';
  if (e instanceof ApiRequestError && e.statusCode === 400) return 'La consulta ya no es válida. Actualiza para empezar de nuevo.';
  if (e instanceof ApiRequestError && e.statusCode === 503) return 'Los adjuntos no están disponibles por el momento. Puedes seguir usando el resto de la aplicación.';
  if (e instanceof ApiRequestError && e.statusCode === 429) return 'Demasiadas consultas. Espera un momento antes de reintentar.';
  return 'No se pudieron consultar los adjuntos. Revisa tu conexión y reintenta.';
}
