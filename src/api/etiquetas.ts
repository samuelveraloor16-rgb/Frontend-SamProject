/** Etiquetas del espacio (CONTRATO_API.md §4, RF-12). */
import { request } from './client';
import type { Etiqueta, Paginated } from './types';

export function listarEtiquetasEspacio(espacioId: string, page = 1): Promise<Paginated<Etiqueta>> {
  return request<Paginated<Etiqueta>>(`/espacios/${encodeURIComponent(espacioId)}/etiquetas?pageSize=100&page=${page}`);
}

/** El backend valida membresía, unicidad y color. */
export function crearEtiquetaEspacio(espacioId: string, nombre: string, color: string): Promise<Etiqueta> {
  return request<Etiqueta>(`/espacios/${encodeURIComponent(espacioId)}/etiquetas`, { method: 'POST', body: { nombre, color } });
}
