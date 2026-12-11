import { ApiRequestError, request } from './client';
import type { EstadoTarea } from './types';

export type RecursoHistorial = { tipo: 'proyecto' | 'tarea'; id: string };
export const CAMPOS_HISTORIAL = {
  nombre: 'Nombre', descripcion: 'Descripción', fechaInicio: 'Fecha de inicio',
  fechaFin: 'Fecha de fin', miembros: 'Miembros', titulo: 'Título',
  prioridad: 'Prioridad', fechaLimite: 'Fecha límite', responsableId: 'Responsable', etiquetas: 'Etiquetas',
} as const;
type Campo = keyof typeof CAMPOS_HISTORIAL;
type Cambio =
  | { accion: 'CREADO' | 'ELIMINADO' | 'ARCHIVADO' | 'DESARCHIVADO'; detalle: Record<string, never> }
  | { accion: 'EDITADO'; detalle: { changedFields: Campo[] } }
  | { accion: 'ESTADO_CAMBIADO'; detalle: { estadoAnterior: EstadoTarea; estadoNuevo: EstadoTarea } }
  | { accion: 'MOVIDO'; detalle: { proyectoOrigenId: string; proyectoDestinoId: string } }
  | { accion: 'ADJUNTO_ACEPTADO'; detalle: { adjuntoId: string; mimeType: 'application/pdf' | 'image/png' | 'image/jpeg'; bytes: number } }
  | { accion: 'ADJUNTO_LISTO' | 'ADJUNTO_ELIMINACION_SOLICITADA' | 'ADJUNTO_ELIMINADO_FISICAMENTE'; detalle: { adjuntoId: string } };
export type RegistroHistorial = Cambio & {
  id: string; entidad: 'PROYECTO' | 'TAREA' | 'ADJUNTO'; entidadId: string;
  actor: { tipo: 'USUARIO' | 'SISTEMA'; id: string | null }; creadoEn: string;
};
export type PaginaHistorial = { datos: RegistroHistorial[]; meta: { limite: number; siguienteCursor: string | null } };
const objeto = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const texto = (v: unknown): v is string => typeof v === 'string' && v.length > 0;
const estado = (v: unknown) => ['PENDIENTE', 'EN_CURSO', 'HECHA'].includes(v as string);
const propias = (v: Record<string, unknown>, keys: string[]) => Object.keys(v).every(k => keys.includes(k)) && keys.every(k => k in v);
function detalleValido(accion: unknown, d: unknown): boolean {
  if (!objeto(d)) return false;
  switch (accion) {
    case 'CREADO': case 'ELIMINADO': case 'ARCHIVADO': case 'DESARCHIVADO': return propias(d, []);
    case 'EDITADO': return propias(d, ['changedFields']) && Array.isArray(d.changedFields) && d.changedFields.every(c => typeof c === 'string' && Object.hasOwn(CAMPOS_HISTORIAL, c));
    case 'ESTADO_CAMBIADO': return propias(d, ['estadoAnterior', 'estadoNuevo']) && estado(d.estadoAnterior) && estado(d.estadoNuevo);
    case 'MOVIDO': return propias(d, ['proyectoOrigenId', 'proyectoDestinoId']) && texto(d.proyectoOrigenId) && texto(d.proyectoDestinoId);
    case 'ADJUNTO_ACEPTADO': return propias(d, ['adjuntoId', 'mimeType', 'bytes']) && texto(d.adjuntoId) && ['application/pdf', 'image/png', 'image/jpeg'].includes(d.mimeType as string) && Number.isInteger(d.bytes) && (d.bytes as number) >= 1 && (d.bytes as number) <= 5242880;
    case 'ADJUNTO_LISTO': case 'ADJUNTO_ELIMINACION_SOLICITADA': case 'ADJUNTO_ELIMINADO_FISICAMENTE': return propias(d, ['adjuntoId']) && texto(d.adjuntoId);
    default: return false;
  }
}
function registroValido(v: unknown): v is RegistroHistorial {
  return objeto(v) && texto(v.id) && texto(v.entidadId) && ['PROYECTO', 'TAREA', 'ADJUNTO'].includes(v.entidad as string)
    && texto(v.creadoEn) && /Z$/.test(v.creadoEn) && Number.isFinite(Date.parse(v.creadoEn))
    && objeto(v.actor) && ['USUARIO', 'SISTEMA'].includes(v.actor.tipo as string)
    && (v.actor.id === null || (v.actor.tipo === 'USUARIO' && texto(v.actor.id))) && detalleValido(v.accion, v.detalle);
}

/** §16.6: solo GET, cursor opaco; jamás se enriquece con identidades históricas. */
export async function listarHistorial(recurso: RecursoHistorial, cursor: string | null, signal?: AbortSignal): Promise<PaginaHistorial> {
  const query = new URLSearchParams({ limite: '20' });
  if (cursor !== null) query.set('cursor', cursor);
  const ruta = recurso.tipo === 'proyecto' ? 'proyectos' : 'tareas';
  const pagina = await request<unknown>(`/${ruta}/${encodeURIComponent(recurso.id)}/historial?${query}`, { signal });
  if (!objeto(pagina) || !Array.isArray(pagina.datos) || pagina.datos.length > 20 || !pagina.datos.every(registroValido)
    || !objeto(pagina.meta) || pagina.meta.limite !== 20
    || !(pagina.meta.siguienteCursor === null || texto(pagina.meta.siguienteCursor))) {
    throw new ApiRequestError(502, 'InvalidHistory', ['No se pudo leer el historial.']);
  }
  return pagina as PaginaHistorial;
}
