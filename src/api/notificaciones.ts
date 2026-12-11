/** Avisos propios mínimos RF-19 (CONTRATO_API.md v1.3 §8.4). */
import { request } from './client';
import { queryString } from './espacios';
import type { Notificacion, Paginated, PaginacionParams } from './types';

export function listarNotificaciones(
  filtros: PaginacionParams & { leida?: boolean } = {},
  signal?: AbortSignal,
): Promise<Paginated<Notificacion>> {
  return request(`/notificaciones${queryString({
    page: filtros.page, pageSize: filtros.pageSize, leida: filtros.leida,
  })}`, { signal });
}

/** No sumar la página ni descontar marcas locales: total visible canónico del backend. */
export async function obtenerTotalNotificacionesPendientes(signal?: AbortSignal): Promise<number> {
  const result = await listarNotificaciones({ page: 1, pageSize: 1, leida: false }, signal);
  if (!Number.isSafeInteger(result.meta.total) || result.meta.total < 0) throw new Error('Total no verificable');
  return result.meta.total;
}

export function marcarNotificacionLeida(id: string): Promise<Notificacion> {
  return request(`/notificaciones/${encodeURIComponent(id)}/leida`, { method: 'PATCH' });
}
