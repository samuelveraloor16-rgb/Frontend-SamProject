/** Endpoints de espacios, miembros e invitaciones (CONTRATO_API.md §2) y Bandeja (§5). */
import { ApiRequestError, request } from './client';
import type {
  AceptarInvitacionResponse,
  BandejaResponse,
  Espacio,
  InvitacionCreada,
  DirectorioMiembrosEspacio,
  Paginated,
  RolEspacio,
  TareaFiltros,
  Tarea,
} from './types';

export function listarEspacios(filtros: { page?: number; pageSize?: number } = {}): Promise<Paginated<Espacio>> {
  return request<Paginated<Espacio>>(`/espacios${queryString(filtros)}`);
}

/** Crea un espacio de equipo; el creador queda ADMINISTRADOR. También crea su Bandeja. */
export function crearEspacio(nombre: string): Promise<Espacio> {
  return request<Espacio>('/espacios', { method: 'POST', body: { nombre } });
}

export function obtenerEspacio(id: string): Promise<Espacio> {
  return request<Espacio>(`/espacios/${id}`);
}

/** Contrato vigente: Backend-SamProject/docs/MIEMBROS_ESPACIO_RF07.md. */
export function listarMiembrosEspacio(id: string, page = 1, signal?: AbortSignal): Promise<DirectorioMiembrosEspacio> {
  return request(`/espacios/${encodeURIComponent(id)}/miembros?page=${page}&pageSize=20`, { signal });
}

export function cambiarRolMiembro(id: string, usuarioId: string, rol: RolEspacio): Promise<{ usuarioId: string; espacioId: string; rol: RolEspacio }> {
  return request(`/espacios/${encodeURIComponent(id)}/miembros/${encodeURIComponent(usuarioId)}`, { method: 'PATCH', body: { rol } });
}

export function quitarMiembro(id: string, usuarioId: string): Promise<void> {
  return request(`/espacios/${encodeURIComponent(id)}/miembros/${encodeURIComponent(usuarioId)}`, { method: 'DELETE' });
}

export function salirEspacio(id: string): Promise<void> {
  return request(`/espacios/${encodeURIComponent(id)}/miembros/me`, { method: 'DELETE' });
}

/** Solo nombre; ADMINISTRADOR, también en el espacio personal (§2). */
export function renombrarEspacio(id: string, nombre: string): Promise<Espacio> {
  return request<Espacio>(`/espacios/${id}`, { method: 'PATCH', body: { nombre } });
}

/** Bandeja de entrada del espacio. Se pide pageSize=1: solo meta.total y meta.proyectoId. */
export function obtenerBandejaTotal(espacioId: string): Promise<BandejaResponse> {
  return request<BandejaResponse>(`/espacios/${espacioId}/bandeja?pageSize=1`);
}

/** Bandeja de entrada con filtros (mismos que el listado de tareas, §5). */
export function listarBandeja(
  espacioId: string,
  filtros: TareaFiltros = {},
): Promise<Paginated<Tarea, { proyectoId?: string }>> {
  return request<Paginated<Tarea, { proyectoId: string }>>(
    `/espacios/${espacioId}/bandeja${queryString(filtros)}`,
  );
}

/** Invitar por correo (solo ADMINISTRADOR). El token llega al invitado por correo. */
export async function invitarMiembro(
  espacioId: string,
  input: { email: string; rol: RolEspacio },
): Promise<InvitacionCreada> {
  const value = await request<InvitacionCreada>(`/espacios/${espacioId}/invitaciones`, {
    method: 'POST',
    body: input,
  });
  if (!value || typeof value.id !== 'string' || !value.id || typeof value.email !== 'string'
    || !['MIEMBRO', 'ADMINISTRADOR'].includes(value.rol) || typeof value.expiraEn !== 'string'
    || !Number.isFinite(Date.parse(value.expiraEn))) {
    throw new ApiRequestError(502, 'InvalidResponse', ['No se pudo verificar la invitación. Actualiza las enviadas antes de reintentar.']);
  }
  return { id: value.id, email: value.email, rol: value.rol, expiraEn: value.expiraEn };
}

/** Aceptar una invitación con el token del enlace (samproject://invitar?token=...). */
export function aceptarInvitacion(token: string): Promise<AceptarInvitacionResponse> {
  return request<AceptarInvitacionResponse>(`/invitaciones/${encodeURIComponent(token)}/aceptar`, {
    method: 'POST',
  });
}

export function queryString(filtros: Record<string, string | number | boolean | undefined>): string {
  const params = new URLSearchParams();
  for (const [clave, valor] of Object.entries(filtros)) {
    if (valor === undefined || valor === '') continue;
    params.set(clave, String(valor));
  }
  const qs = params.toString();
  return qs ? `?${qs}` : '';
}
