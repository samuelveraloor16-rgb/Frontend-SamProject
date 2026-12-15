import { Directory, File, Paths } from 'expo-file-system';
import { uuid } from 'expo';
import { Platform } from 'react-native';
import { ADJUNTO_MAX, ADJUNTO_MIMES, archivoAdjuntoValido, extensionAdjunto, validarAdjunto, type Adjunto, type MimeAdjunto } from '../api/adjuntos';
import { crearIntencionAdjunto, descargarAdjunto, type ContextoAdjuntos } from '../api/adjuntosTransferencia';

const error = () => new Error('No se pudo preparar el archivo privado.');
/** Sin instalaciones: picker real incluido en expo-file-system58. No invocado por UI.
 * Solo lee el archivo elegido explícitamente, jamás recorre documentos del usuario.
 */
export async function seleccionarIntencionAdjunto(tareaId: string, c: ContextoAdjuntos) {
  const comprobar = () => { if (c.signal.aborted || !c.vigente()) throw error(); };
  comprobar(); if (Platform.OS !== 'android' && Platform.OS !== 'ios') throw error();
  const picked = await File.pickFileAsync({ multipleFiles: false, mimeTypes: [...ADJUNTO_MIMES] });
  comprobar(); if (picked.canceled) return null;
  const file = picked.result;
  if (!archivoAdjuntoValido(file.name, file.type, file.size)) throw error();
  const nombre = file.name, mime = file.type as MimeAdjunto, size = file.size;
  // Leer acotado aunque el proveedor cambie el archivo después de consultar size.
  const reader = file.readableStream().getReader(), bytes = new Uint8Array(size);
  const cancel = () => { void reader.cancel().catch(() => {}); };
  c.signal.addEventListener('abort', cancel, { once: true });
  try {
    let used = 0;
    while (true) {
      comprobar(); const { done, value } = await reader.read(); if (done) break;
      if (used + value.length > size || used + value.length > ADJUNTO_MAX) throw error();
      bytes.set(value, used); used += value.length;
    }
    comprobar(); if (used !== size) throw error();
    const intencion = crearIntencionAdjunto(tareaId, nombre, mime, bytes, uuid.v4());
    const descartar = () => intencion.descartar();
    c.signal.addEventListener('abort', descartar, { once: true });
    return { nombre, mime, tamanoBytes: size, enviar: async () => { comprobar(); return intencion.enviar(c); },
      descartar: () => { c.signal.removeEventListener('abort', descartar); descartar(); } };
  } finally { bytes.fill(0); c.signal.removeEventListener('abort', cancel); await reader.cancel().catch(() => {}); }
}

/** Temporal privado efímero: el dueño DEBE abortar al cambiar sesión/foco.
 * No toca RF23 ni archivos elegidos. URI solo para un consumidor nativo autorizado.
 * No se abre ni comparte automáticamente; todavía sin llamador UI operativo.
 */
export async function prepararDescargaAdjunto(adjunto: Adjunto, c: ContextoAdjuntos) {
  const a = { ...validarAdjunto(adjunto) };
  const bytes = await descargarAdjunto(a, c);
  const root = new Directory(Paths.cache, 'samproject-adjuntos-v1');
  const dir = new Directory(root, uuid.v4());
  const nombre = `adjunto.${extensionAdjunto(a.mimeType)}`;
  const file = new File(dir, nombre);
  let writing = true, discarded = false;
  const limpiar = () => {
    discarded = true;
    if (writing || !dir.exists) return;
    // Fixed depth + allowlist. Nunca borrar recursivamente entradas desconocidas.
    const rows = dir.list();
    if (rows.some(v => !(v instanceof File) || v.name !== nombre)) throw error();
    for (const row of rows) row.delete();
    dir.delete();
  };
  const cancel = () => { try { limpiar(); } catch { /* Conserva residuo propio; no declara borrado. */ } };
  c.signal.addEventListener('abort', cancel, { once: true });
  try {
    if (c.signal.aborted || !c.vigente()) throw error();
    root.create({ intermediates: true, idempotent: true }); dir.create(); file.create();
    await file.write(bytes); writing = false;
    if (discarded || c.signal.aborted || !c.vigente() || file.size !== bytes.length) throw error();
    return {
      usar: <T,>(consumer: (uri: string, mime: MimeAdjunto) => T) => {
        if (discarded || c.signal.aborted || !c.vigente()) { cancel(); throw error(); }
        return consumer(file.uri, a.mimeType);
      },
      limpiar: () => { limpiar(); c.signal.removeEventListener('abort', cancel); },
    };
  } catch (e) { writing = false; cancel(); c.signal.removeEventListener('abort', cancel); throw e; }
  finally { bytes.fill(0); }
}
