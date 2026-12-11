/** Invitaciones internas RF06/07. Sin correo externo, selectores de identidad ni tokens. */
import { request, ApiRequestError } from './client';
import { queryString } from './espacios';
import type { AceptarInvitacionResponse, Paginated, RolEspacio } from './types';

export type BandejaInvitaciones = 'recibidas' | 'enviadas';
export type InvitacionInterna = { id: string; email: string; rol: RolEspacio; estado: 'PENDIENTE';
  espacio: { id: string; nombre: string }; expiraEn: string; creadoEn: string };
const object = (x: unknown): x is Record<string, unknown> => !!x && typeof x === 'object' && !Array.isArray(x);
const text = (x: unknown): x is string => typeof x === 'string' && !!x.trim();
const role = (x: unknown): x is RolEspacio => x === 'MIEMBRO' || x === 'ADMINISTRADOR';
const integer = (x: unknown): x is number => Number.isSafeInteger(x) && (x as number) >= 0;
const date = (x: unknown): x is string => text(x) && Number.isFinite(Date.parse(x));
function invalid(): never { throw new ApiRequestError(502, 'InvalidResponse', ['No se pudo verificar la respuesta de invitaciones.']); }

export async function listarInvitaciones(bandeja: BandejaInvitaciones, page = 1, pageSize = 20,
  signal?: AbortSignal): Promise<Paginated<InvitacionInterna>> {
  if (!['recibidas', 'enviadas'].includes(bandeja) || !Number.isSafeInteger(page) || page < 1
    || !Number.isSafeInteger(pageSize) || pageSize < 1 || pageSize > 100) invalid();
  const v = await request<unknown>(`/invitaciones/${bandeja}${queryString({ page, pageSize })}`,
    { signal, headers: { 'Cache-Control': 'no-store' } });
  if (!object(v) || !Array.isArray(v.datos) || !object(v.meta)) invalid();
  const m = v.meta;
  if (!integer(m.pagina) || m.pagina !== page || !integer(m.tamanoPagina) || m.tamanoPagina !== pageSize
    || !integer(m.total) || !integer(m.totalPaginas) || v.datos.length > pageSize) invalid();
  const datos = v.datos.map((x: unknown): InvitacionInterna => {
    if (!object(x) || !text(x.id) || !text(x.email) || !role(x.rol) || x.estado !== 'PENDIENTE'
      || !object(x.espacio) || !text(x.espacio.id) || !text(x.espacio.nombre) || !date(x.expiraEn) || !date(x.creadoEn)) invalid();
    return { id: x.id, email: x.email, rol: x.rol, estado: 'PENDIENTE',
      espacio: { id: x.espacio.id, nombre: x.espacio.nombre }, expiraEn: x.expiraEn, creadoEn: x.creadoEn };
  });
  return { datos, meta: { pagina: m.pagina, tamanoPagina: m.tamanoPagina, total: m.total, totalPaginas: m.totalPaginas } };
}
export async function aceptarInvitacionInterna(id: string): Promise<AceptarInvitacionResponse> {
  if (!text(id)) invalid();
  const v = await request<unknown>(`/invitaciones/recibidas/${encodeURIComponent(id)}/aceptar`, { method: 'POST' });
  if (!object(v) || !object(v.espacio) || !text(v.espacio.id) || !text(v.espacio.nombre)
    || !role(v.espacio.miRol) || !text(v.mensaje)) invalid();
  return { espacio: { id: v.espacio.id, nombre: v.espacio.nombre, miRol: v.espacio.miRol }, mensaje: v.mensaje };
}
export async function rechazarInvitacionInterna(id: string): Promise<void> {
  if (!text(id)) invalid();
  const v = await request<unknown>(`/invitaciones/recibidas/${encodeURIComponent(id)}/rechazar`, { method: 'POST' });
  if (!object(v) || !text(v.mensaje)) invalid();
}
