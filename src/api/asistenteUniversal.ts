/** Transporte universal aislado. La gestión de intenciones y permisos pertenece al host. */
import { ApiRequestError, request } from './client';
import type { ConsultaAsistenteUniversal, ConsultaUniversalEnCurso, ConsumoAsistenteUniversal,
  HistorialAsistenteUniversal, ResultadoAsistenteUniversal } from './asistenteUniversal.types';

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const obj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const text = (v: unknown): v is string => typeof v === 'string' && v.trim().length > 0;
const integer = (v: unknown): v is number => Number.isSafeInteger(v) && (v as number) >= 0;
const invalid = () => new ApiRequestError(502, 'InvalidResponse', ['No se pudo verificar la respuesta del asistente.']);
const validation = () => new ApiRequestError(400, 'Bad Request', ['La solicitud del asistente no es válida.']);

function resultado(v: unknown): v is ResultadoAsistenteUniversal {
  if (!obj(v) || !text(v.respuesta) || !(v.conversacionId === null || typeof v.conversacionId === 'string' && uuid.test(v.conversacionId))
    || !integer(v.turno) || (v.conversacionId === null && v.turno !== 0) || (v.conversacionId !== null && v.turno < 1)
    || typeof v.consultaCobrada !== 'boolean' || !obj(v.contextoEfectivo)) return false;
  const c = v.contextoEfectivo;
  if (!obj(c.alcance) || !text(c.alcance.tipo) || !Array.isArray(c.proyectos) || c.proyectos.length > 20
    || typeof c.completo !== 'boolean' || c.limiteProyectos !== 20 || c.instantaneasIndependientes !== true || !text(c.zonaHoraria)) return false;
  const a = c.alcance;
  if (a.tipo === 'SELECCION' ? !Array.isArray(a.proyectoIds) || !a.proyectoIds.every(text)
    : a.tipo === 'ESPACIO' || a.tipo === 'PROYECTO' || a.tipo === 'TAREA' ? !text(a.id)
      : a.tipo !== 'INICIO' && a.tipo !== 'MI_DIA') return false;
  return c.proyectos.every(p => obj(p) && text(p.proyectoId) && text(p.espacioId)
    && (p.nombre === undefined || typeof p.nombre === 'string') && (p.espacioNombre === undefined || typeof p.espacioNombre === 'string'));
}

/** Solo preserva estado y Retry-After; no propaga cuerpos de error arbitrarios. */
function seguro(e: unknown): never {
  if (e instanceof Error && e.name === 'AbortError') { const a = new Error('Solicitud cancelada.'); a.name = 'AbortError'; throw a; }
  if (e instanceof ApiRequestError) {
    const cuota = e.statusCode === 429 && e.error === 'Too Many Requests' && e.mensajes.length === 1
      && e.mensajes[0] === 'Límite de consultas del asistente alcanzado';
    const frecuencia = e.statusCode === 429 && e.error === 'ThrottlerException' && e.mensajes.length === 1
      && e.mensajes[0] === 'ThrottlerException: Too Many Requests';
    throw new ApiRequestError(e.statusCode, cuota ? 'CuotaAsistente' : frecuencia ? 'FrecuenciaAsistente'
      : e.statusCode === 0 && e.error === 'SessionChanged' ? 'SessionChanged' : 'AsistenteError',
    [cuota ? 'Límite de consultas del asistente alcanzado.' : frecuencia ? 'Demasiadas solicitudes. Espera antes de volver a intentarlo.'
      : 'No se pudo completar la solicitud del asistente.'], e.retryAfterSeconds);
  }
  throw invalid();
}

export async function consultarUniversal(clave: string, body: ConsultaAsistenteUniversal, signal?: AbortSignal): Promise<ResultadoAsistenteUniversal | ConsultaUniversalEnCurso> {
  if (!uuid.test(clave) || !body || !text(body.pregunta) || body.pregunta.length > 2000 || !obj(body.vista)) throw validation();
  const vista = body.vista;
  if (vista.tipo === 'INICIO' || vista.tipo === 'MI_DIA') { if (Object.keys(vista).length !== 1) throw validation(); }
  else if (!['ESPACIO', 'PROYECTO', 'TAREA'].includes(vista.tipo as string) || !('id' in vista) || !text(vista.id) || Object.keys(vista).length !== 2) throw validation();
  const continuation = body.conversacionId !== undefined || body.turnoAnterior !== undefined;
  if (Object.keys(body).length !== (continuation ? 4 : 2) || (continuation && (typeof body.conversacionId !== 'string'
    || !uuid.test(body.conversacionId) || !integer(body.turnoAnterior) || body.turnoAnterior < 1))) throw validation();
  try {
    let status: number | null = null;
    const v = await request<unknown>('/asistente/universal/consultas', { method: 'POST', body, signal,
      headers: { 'Cache-Control': 'no-store', 'Idempotency-Key': clave }, onResponseStatus: code => { status = code; } });
    if (status === 202 && obj(v) && v.estado === 'EN_CURSO' && v.reintentarConMismaClave === true && Object.keys(v).length === 2)
      return { estado: 'EN_CURSO', reintentarConMismaClave: true };
    if (status !== 200 || !resultado(v)) throw invalid();
    return v;
  } catch (e) { return seguro(e); }
}

export async function obtenerConsumoUniversal(signal?: AbortSignal): Promise<ConsumoAsistenteUniversal> {
  try {
    const v = await request<unknown>('/asistente/universal/consumo', { signal, headers: { 'Cache-Control': 'no-store' } });
    if (!obj(v) || v.limite !== 10 || !integer(v.consumidas) || !integer(v.saldo) || !text(v.zona)
      || !text(v.inicio) || !text(v.refillEn) || !integer(v.retryAfterSegundos)) throw invalid();
    return v as unknown as ConsumoAsistenteUniversal;
  } catch (e) { return seguro(e); }
}

export async function obtenerHistorialUniversal(id: string, antesDeTurno?: number, signal?: AbortSignal): Promise<HistorialAsistenteUniversal> {
  if (!uuid.test(id) || (antesDeTurno !== undefined && (!integer(antesDeTurno) || antesDeTurno < 1))) throw validation();
  try {
    const suffix = antesDeTurno === undefined ? '' : `?antesDeTurno=${antesDeTurno}`;
    const v = await request<unknown>(`/asistente/universal/conversaciones/${encodeURIComponent(id)}${suffix}`, { signal, headers: { 'Cache-Control': 'no-store' } });
    if (!obj(v) || v.conversacionId !== id || !Array.isArray(v.mensajes) || v.mensajes.length > 20
      || !v.mensajes.every(m => obj(m) && text(m.pregunta) && resultado(m.resultado) && m.resultado.conversacionId === id)
      || !obj(v.meta) || v.meta.tamanoPagina !== 20 || !(v.meta.siguienteAntesDeTurno === null
        || integer(v.meta.siguienteAntesDeTurno) && v.meta.siguienteAntesDeTurno > 0)) throw invalid();
    return v as unknown as HistorialAsistenteUniversal;
  } catch (e) { return seguro(e); }
}
