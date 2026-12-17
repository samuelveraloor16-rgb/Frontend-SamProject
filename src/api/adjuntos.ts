import { ApiRequestError, request } from './client';

export const ADJUNTO_MAX = 5242880;
export const ADJUNTO_MIMES = ['application/pdf', 'image/jpeg', 'image/png'] as const;
export type MimeAdjunto = typeof ADJUNTO_MIMES[number];
export type Adjunto = {
  id: string; tareaId: string; nombreArchivo: string; mimeType: MimeAdjunto;
  tamanoBytes: number; subidoPorId: string; estado: 'ANALIZANDO' | 'LISTO' | 'RECHAZADO'; creadoEn: string;
};
export type PaginaAdjuntos = { datos: Adjunto[]; meta: { limite: number; siguienteCursor: string | null } };
const objeto = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const texto = (v: unknown): v is string => typeof v === 'string' && v.length > 0;
const exacto = (v: Record<string, unknown>, keys: string[]) => Object.keys(v).length === keys.length && keys.every(k => Object.hasOwn(v, k));
export const nombreAdjuntoValido = (n: unknown): n is string => typeof n === 'string' && [...n].length >= 1 && [...n].length <= 180
  && !/[\p{Cc}\p{Cf}\p{Cs}/\\:]/u.test(n) && n !== '.' && n !== '..';
export const extensionAdjunto = (m: MimeAdjunto) => ({ 'application/pdf': 'pdf', 'image/jpeg': 'jpg', 'image/png': 'png' })[m];
export function archivoAdjuntoValido(nombre: string, mime: unknown, bytes: number): mime is MimeAdjunto {
  const extensions: Record<string, RegExp> = { 'application/pdf': /\.pdf$/i, 'image/jpeg': /\.jpe?g$/i, 'image/png': /\.png$/i };
  return nombreAdjuntoValido(nombre) && typeof mime === 'string' && Object.hasOwn(extensions, mime)
    && extensions[mime].test(nombre) && Number.isSafeInteger(bytes) && bytes >= 1 && bytes <= ADJUNTO_MAX;
}
const invalido = () => new ApiRequestError(502, 'InvalidAttachment', ['No se pudo verificar la respuesta de adjuntos.']);
export function validarAdjunto(v: unknown, tareaId?: string): Adjunto {
  if (!objeto(v) || !exacto(v, ['id', 'tareaId', 'nombreArchivo', 'mimeType', 'tamanoBytes', 'subidoPorId', 'estado', 'creadoEn'])
    || !texto(v.id) || !texto(v.tareaId) || (tareaId !== undefined && v.tareaId !== tareaId) || !texto(v.subidoPorId)
    || !archivoAdjuntoValido(v.nombreArchivo as string, v.mimeType as string, v.tamanoBytes as number)
    || !['ANALIZANDO', 'LISTO', 'RECHAZADO'].includes(v.estado as string) || !texto(v.creadoEn) || !/Z$/.test(v.creadoEn) || !Number.isFinite(Date.parse(v.creadoEn))) throw invalido();
  return v as Adjunto;
}
/** No capacidades inferidas desde un 200, un rol o un flag local. Solo metadatos. */
export async function listarAdjuntos(tareaId: string, cursor: string | null, signal?: AbortSignal): Promise<PaginaAdjuntos> {
  if (cursor !== null && (!texto(cursor) || cursor.length > 2048)) throw invalido();
  const query = new URLSearchParams({ limite: '20' });
  if (cursor !== null) query.set('cursor', cursor);
  const p = await request<unknown>(`/tareas/${encodeURIComponent(tareaId)}/adjuntos?${query}`, { signal });
  if (!objeto(p) || !exacto(p, ['datos', 'meta']) || !Array.isArray(p.datos) || p.datos.length > 20 || !objeto(p.meta)
    || !exacto(p.meta, ['limite', 'siguienteCursor']) || p.meta.limite !== 20
    || !(p.meta.siguienteCursor === null || (texto(p.meta.siguienteCursor) && p.meta.siguienteCursor.length <= 2048))) throw invalido();
  const datos = p.datos.map(v => validarAdjunto(v, tareaId));
  if (new Set(datos.map(v => v.id)).size !== datos.length) throw invalido();
  return { datos, meta: { limite: 20, siguienteCursor: p.meta.siguienteCursor as string | null } };
}
/** Visibilidad del permiso, no habilitación operativa ni sustituto de autorización servidor. */
export function puedeEliminarAdjunto(a: Adjunto, usuarioId: string, rolActual: 'ADMINISTRADOR' | 'MIEMBRO' | null, archivado: boolean) {
  return !archivado && rolActual !== null && (a.subidoPorId === usuarioId || rolActual === 'ADMINISTRADOR');
}
