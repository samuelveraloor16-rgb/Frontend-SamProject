/** Endpoints de proyectos (CONTRATO_API.md §3). El progreso lo calcula el backend (RF-11). */
import { request } from './client';
import { queryString } from './espacios';
import type { Paginated, ProgresoProyecto, Proyecto } from './types';

export function listarProyectos(
  espacioId: string,
  params: { page?: number; pageSize?: number; q?: string; archivados?: boolean } = {},
): Promise<Paginated<Proyecto>> {
  const qs = queryString(params);
  return request<Paginated<Proyecto>>(`/espacios/${espacioId}/proyectos${qs}`);
}

export type CrearProyectoInput = {
  nombre: string;
  descripcion?: string;
  fechaInicio?: string;
  fechaFin?: string;
  miembros?: string[];
} & ({ plantillaId: string; plantillaVersion: string } | { plantillaId?: never; plantillaVersion?: never });

export type CatalogoPlantillas = { version: string; plantillas: { id: string; nombre: string; tareas: string[] }[] };

export function obtenerPlantillas(signal?: AbortSignal): Promise<CatalogoPlantillas> {
  return request('/plantillas-proyectos', { signal });
}

export function crearProyecto(
  espacioId: string,
  input: CrearProyectoInput,
): Promise<Proyecto> {
  return request<Proyecto>(`/espacios/${espacioId}/proyectos`, {
    method: 'POST',
    body: input,
  });
}

export function obtenerProyecto(proyectoId: string): Promise<Proyecto> {
  return request<Proyecto>(`/proyectos/${encodeURIComponent(proyectoId)}`);
}

export type ActualizarProyectoInput = {
  nombre?: string;
  descripcion?: string | null;
  fechaInicio?: string | null;
  fechaFin?: string | null;
  miembros?: string[];
};

export function actualizarProyecto(id: string, input: ActualizarProyectoInput): Promise<Proyecto> {
  return request(`/proyectos/${encodeURIComponent(id)}`, { method: 'PATCH', body: input });
}

export function archivarProyecto(id: string, archivado: boolean): Promise<Proyecto> {
  return request(`/proyectos/${encodeURIComponent(id)}/archivar`, { method: 'POST', body: { archivado } });
}

/** RF-11: total, hechas, pendientes, enCurso, vencidas y progreso (1 decimal). */
export function obtenerProgreso(proyectoId: string): Promise<ProgresoProyecto> {
  return request<ProgresoProyecto>(`/proyectos/${proyectoId}/progreso`);
}

/**
 * DELETE /proyectos/:id — solo ADMINISTRADOR del espacio y nunca la Bandeja.
 * El borrado es físico y en cascada; responde 204 sin cuerpo.
 */
export function eliminarProyecto(proyectoId: string): Promise<void> {
  return request<void>(`/proyectos/${encodeURIComponent(proyectoId)}`, { method: 'DELETE' });
}
