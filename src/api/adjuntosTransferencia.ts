import { fetch as expoFetch } from 'expo/fetch';
import { API_BASE_URL } from './config';
import { ApiRequestError } from './client';
import { ADJUNTO_MAX, archivoAdjuntoValido, extensionAdjunto, validarAdjunto, type Adjunto, type MimeAdjunto } from './adjuntos';

export type ContextoAdjuntos = { jwt: string; signal: AbortSignal; vigente: () => boolean };
const fallo = (status: number) => new ApiRequestError(status, 'AttachmentTransfer', [status === 503
  ? 'Los adjuntos no están disponibles por el momento.' : status === 409 ? 'No se pudo completar la solicitud. Consulta los adjuntos antes de reintentar.'
    : 'No se pudo completar la transferencia del adjunto.']);
async function falloBackend(response: Response) {
  try {
    const body = await response.json() as { message?: unknown; error?: unknown };
    const mensajes = Array.isArray(body.message) ? body.message.filter((v): v is string => typeof v === 'string' && v.length > 0)
      : typeof body.message === 'string' && body.message.length > 0 ? [body.message] : [];
    if (mensajes.length > 0) return new ApiRequestError(response.status, typeof body.error === 'string' ? body.error : 'AttachmentTransfer', mensajes);
  } catch { /* La respuesta de error puede no ser JSON. */ }
  return fallo(response.status);
}
function comprobar(c: ContextoAdjuntos) {
  if (c.signal.aborted || !c.vigente()) throw fallo(-1);
  if (!c.jwt) throw fallo(401);
}
/** Timeout y cancelación acotados incluso si el transporte no resuelve. */
async function transferencia<T>(c: ContextoAdjuntos, run: (signal: AbortSignal) => Promise<T>): Promise<T> {
  comprobar(c);
  const abort = new AbortController();
  let reject: (e: Error) => void = () => {};
  const stopped = new Promise<never>((_, r) => { reject = r; });
  const stop = (status: number) => { abort.abort(); reject(fallo(status)); };
  const cancel = () => stop(-1);
  c.signal.addEventListener('abort', cancel, { once: true });
  const timer = setTimeout(() => stop(0), 60000);
  try { const value = await Promise.race([run(abort.signal), stopped]); comprobar(c); return value; }
  catch (e) { if (e instanceof ApiRequestError) throw e; throw fallo(0); }
  finally { clearTimeout(timer); c.signal.removeEventListener('abort', cancel); abort.abort(); }
}
async function enviar(path: string, c: ContextoAdjuntos, signal: AbortSignal, options: RequestInit, status: number) {
  comprobar(c);
  const url = `${API_BASE_URL}${path}`;
  const response = await expoFetch(url, { ...options, headers: { ...options.headers, Authorization: `Bearer ${c.jwt}` }, signal, redirect: 'error', credentials: 'omit' });
  comprobar(c);
  if (response.redirected || response.url !== url) throw fallo(502);
  if (response.status !== status) throw await falloBackend(response);
  return response;
}
/** Intención inmutable, clave estable y exclusión de doble envío; cero retry automático.
 * No exporta bytes ni JWT a caché. No tiene llamador UI hasta acuerdo operativo backend.
 */
export function crearIntencionAdjunto(tareaId: string, nombre: string, mime: MimeAdjunto, bytes: Uint8Array, clave: string, now = Date.now) {
  if (!archivoAdjuntoValido(nombre, mime, bytes.length) || !/^[A-Za-z0-9_-]{1,128}$/.test(clave)) throw fallo(400);
  let copia: Uint8Array<ArrayBuffer> | null = new Uint8Array(bytes);
  const inicio = now(); let ocupado = false;
  let origen: ContextoAdjuntos | null = null;
  return {
    descartar: () => { copia?.fill(0); copia = null; },
    enviar: async (c: ContextoAdjuntos) => {
      comprobar(c);
      if (origen && (origen.jwt !== c.jwt || origen.signal.aborted || !origen.vigente())) throw fallo(-1);
      origen ??= c;
      // Ventana local conservadora: nunca reutilizar automáticamente tras 24h.
      if (!copia || ocupado || now() < inicio || now() - inicio >= 24 * 3600000) throw fallo(409);
      ocupado = true;
      try {
        return await transferencia(c, async signal => {
          const body = new FormData();
          body.append('archivo', new Blob([copia!.slice().buffer], { type: mime }), nombre);
          const res = await enviar(`/tareas/${encodeURIComponent(tareaId)}/adjuntos`, c, signal,
            { method: 'POST', headers: { Accept: 'application/json', 'Idempotency-Key': clave }, body }, 202);
          const a = validarAdjunto(await res.json(), tareaId);
          if (a.nombreArchivo !== nombre || a.mimeType !== mime || a.tamanoBytes !== copia?.length || a.estado !== 'ANALIZANDO') throw fallo(502);
          return a;
        });
      } finally { ocupado = false; }
    },
  };
}
export function crearIntencionEliminarAdjunto(id: string, clave: string, now = Date.now) {
  if (!id || !/^[A-Za-z0-9_-]{1,128}$/.test(clave)) throw fallo(400);
  const inicio = now(); let ocupado = false;
  let origen: ContextoAdjuntos | null = null;
  return async (c: ContextoAdjuntos) => {
    comprobar(c);
    if (origen && (origen.jwt !== c.jwt || origen.signal.aborted || !origen.vigente())) throw fallo(-1);
    origen ??= c;
    if (ocupado || now() < inicio || now() - inicio >= 24 * 3600000) throw fallo(409);
    ocupado = true;
    try {
      return await transferencia(c, async signal => {
        const res = await enviar(`/adjuntos/${encodeURIComponent(id)}`, c, signal,
          { method: 'DELETE', headers: { Accept: 'application/json', 'Idempotency-Key': clave } }, 202);
        const v = await res.json() as Record<string, unknown>;
        if (!v || Object.keys(v).length !== 2 || v.id !== id || v.estado !== 'ELIMINACION_PENDIENTE') throw fallo(502);
        return { id, estado: 'ELIMINACION_PENDIENTE' as const };
      });
    } finally { ocupado = false; }
  };
}
/** Solo recibe metadata verificada; nombre fijo por MIME, nunca ruta/URL del servidor. */
export function descargarAdjunto(adjunto: Adjunto, c: ContextoAdjuntos): Promise<Uint8Array> {
  // El llamador puede refrescar/mutar su metadata durante los awaits. La respuesta
  // debe contrastarse siempre con la identidad, MIME y longitud de esta petición.
  const a = { ...validarAdjunto(adjunto) };
  if (a.estado !== 'LISTO') return Promise.reject(fallo(409));
  return transferencia(c, async signal => {
    const res = await enviar(`/adjuntos/${encodeURIComponent(a.id)}/contenido`, c, signal, { method: 'GET', headers: { Accept: a.mimeType } }, 200);
    let reader: ReadableStreamDefaultReader<Uint8Array> | undefined;
    try {
      const h = res.headers, length = h.get('content-length');
      if (h.get('content-type') !== a.mimeType || h.get('content-disposition') !== `attachment; filename="adjunto.${extensionAdjunto(a.mimeType)}"`
        || h.get('x-content-type-options')?.toLowerCase() !== 'nosniff'
        || h.get('cache-control')?.toLowerCase().replace(/\s/g, '') !== 'private,no-store'
        || h.get('content-security-policy') !== "sandbox; default-src 'none'"
        || (h.get('content-encoding') !== null && h.get('content-encoding') !== 'identity')
        || length === null || !/^\d+$/.test(length) || Number(length) !== a.tamanoBytes || Number(length) > ADJUNTO_MAX || !res.body) throw fallo(502);
      reader = res.body.getReader();
      const bytes = new Uint8Array(a.tamanoBytes);
      const cancel = () => { bytes.fill(0); void reader?.cancel().catch(() => {}); };
      signal.addEventListener('abort', cancel, { once: true });
      try {
        let size = 0;
        while (true) {
          comprobar(c); if (signal.aborted) throw fallo(-1);
          const { value, done } = await reader.read();
          if (done) break;
          if (!value || size + value.length > bytes.length) throw fallo(502);
          bytes.set(value, size); size += value.length;
        }
        comprobar(c); if (signal.aborted || size !== bytes.length) throw fallo(502);
        return bytes;
      } catch (e) { bytes.fill(0); throw e; }
      finally { signal.removeEventListener('abort', cancel); }
    } finally { if (reader) await reader.cancel().catch(() => {}); else await res.body?.cancel().catch(() => {}); }
  });
}
