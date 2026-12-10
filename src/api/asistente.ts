/** Contrato §22.5.0 prevalece para Groq. Sin historial, cuota local, retries ni logs. */
import { ApiRequestError, request } from './client';

export interface ConsultaAsistente { pregunta: string }
export interface RespuestaAsistente { respuesta: string }
export const AVISO_GROQ_VERSION = 'groq-aviso-v1.0' as const;
export type ConsultaGroq = ConsultaAsistente;
export type TipoErrorAsistente = 'validacion' | 'no_autenticado' | 'no_encontrado'
  | 'desactivado' | 'limite' | 'no_disponible' | 'interno' | 'red'
  | 'sesion_cambiada' | 'respuesta_invalida' | 'consentimiento';

/** Solo datos seguros: jamás conservar error/cause/body/headers crudos. */
export class AsistenteRequestError extends ApiRequestError {
  constructor(readonly tipo: TipoErrorAsistente, status: number, error: string,
    mensaje: string, retryAfterSeconds: number | null = null,
    readonly limiteCompartido = false) {
    super(status, error, [mensaje], retryAfterSeconds);
    this.name = 'AsistenteRequestError';
  }
}

function falloSeguro(error: unknown): AsistenteRequestError {
  if (error instanceof AsistenteRequestError) return error;
  if (error instanceof ApiRequestError) {
    switch (error.statusCode) {
      case 400: return new AsistenteRequestError('validacion', 400, 'Bad Request', 'Argumentos no válidos');
      case 401: return new AsistenteRequestError('no_autenticado', 401, 'Unauthorized', 'Autenticación requerida');
      case 403: return error.mensajes.length === 1 && error.mensajes[0] === 'Consentimiento del asistente requerido'
        ? new AsistenteRequestError('consentimiento', 403, 'Forbidden', 'Consentimiento del asistente requerido')
        : new AsistenteRequestError('desactivado', 403, 'Forbidden', 'Asistente desactivado');
      case 404: return new AsistenteRequestError('no_encontrado', 404, 'Not Found', 'Recurso no encontrado');
      // No distinguir cuota diaria de throttle por mensajes del servidor.
      case 429: return new AsistenteRequestError('limite', 429, 'Too Many Requests',
        'Límite de consultas alcanzado. Espera antes de volver a intentarlo.', error.retryAfterSeconds,
        error.error === 'ThrottlerException');
      case 503: return new AsistenteRequestError('no_disponible', 503, 'Service Unavailable', 'Servicio no disponible');
      case 500: return new AsistenteRequestError('interno', 500, 'Internal Server Error', 'No se pudo completar la solicitud');
      case 0: return error.error === 'SessionChanged'
        ? new AsistenteRequestError('sesion_cambiada', 0, 'SessionChanged', 'La sesión de esta solicitud ya no está vigente.')
        : new AsistenteRequestError('red', 0, 'NetworkError', 'No pudimos completar la consulta. Revisa tu conexión.');
    }
  }
  return new AsistenteRequestError('respuesta_invalida', 502, 'InvalidResponse', 'El servidor devolvió una respuesta inesperada.');
}

/** B1 histórico para arnés aislado: la UI activa usa exclusivamente consultarAsistenteGroq.
 * La sesión global y su invalidación401 son exclusivamente las de request().
 * Cancelar/perder respuesta no implica reembolso ni autoriza replay automático.
 */
export async function consultarAsistente(proyectoId: string, consulta: ConsultaAsistente,
  signal?: AbortSignal): Promise<RespuestaAsistente> {
  return enviarConsulta(proyectoId, consulta, { pregunta: consulta?.pregunta }, signal);
}

/** Producción LAN: consentimiento gestionado por el servidor, sin aceptación en el body. */
export async function consultarAsistenteGroq(proyectoId: string, consulta: ConsultaGroq,
  signal?: AbortSignal): Promise<RespuestaAsistente> {
  return enviarConsulta(proyectoId, consulta, { pregunta: consulta?.pregunta }, signal);
}

export interface ConsentimientoAsistente { version: typeof AVISO_GROQ_VERSION; aceptado: boolean }
async function consentimiento(method: 'GET' | 'POST' | 'DELETE', signal?: AbortSignal): Promise<ConsentimientoAsistente> {
  try {
    const value = await request<unknown>('/asistente/consentimiento', {
      method, signal, headers: { 'Cache-Control': 'no-store' },
      ...(method === 'POST' ? { body: { version: AVISO_GROQ_VERSION } } : {}),
    });
    if (!registro(value) || Object.keys(value).length !== 2 || value.version !== AVISO_GROQ_VERSION
      || typeof value.aceptado !== 'boolean') throw new AsistenteRequestError('respuesta_invalida', 502, 'InvalidResponse', 'No se pudo verificar la versión del aviso.');
    return value as unknown as ConsentimientoAsistente;
  } catch (error) { throw falloSeguro(error); }
}
export const obtenerConsentimientoAsistente = (signal?: AbortSignal) => consentimiento('GET', signal);
export const aceptarConsentimientoAsistente = (signal?: AbortSignal) => consentimiento('POST', signal);
export const retirarConsentimientoAsistente = (signal?: AbortSignal) => consentimiento('DELETE', signal);

// No convertir datos estructurados en prosa ni ocultar fechas legítimas de una respuesta natural.
function esEstructuraJson(texto: string): boolean {
  const trimmed = texto.trim();
  const candidate = trimmed.replace(/^```(?:json)?\s*([\s\S]*?)\s*```$/i, '$1');
  if (!candidate.startsWith('{') && !candidate.startsWith('[')) return false;
  try { const parsed: unknown = JSON.parse(candidate); return parsed !== null && typeof parsed === 'object'; }
  catch { return false; }
}

/** Solo zona del dispositivo reconocida por Intl; sin persistencia ni default cliente. */
function cabeceraZonaDispositivo(): Record<string, string> {
  try {
    const zone: unknown = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (typeof zone !== 'string' || zone.length > 128
      || !/^[A-Za-z][A-Za-z0-9._+/-]*$/.test(zone)) return {};
    const canonical = new Intl.DateTimeFormat('en', { timeZone: zone }).resolvedOptions().timeZone;
    if (!canonical || !/^[A-Za-z][A-Za-z0-9._+/-]*$/.test(canonical)) return {};
    return { 'X-Sam-Time-Zone': canonical };
  } catch { return {}; } // Intl ausente/incompleto: el servidor aplica su default explícito.
}

async function enviarConsulta(proyectoId: string, consulta: ConsultaAsistente, body: ConsultaAsistente | ConsultaGroq,
  signal?: AbortSignal): Promise<RespuestaAsistente> {
  if (typeof proyectoId !== 'string' || !proyectoId || !consulta
    || typeof consulta.pregunta !== 'string' || !consulta.pregunta.trim() || consulta.pregunta.length > 2000) {
    throw new AsistenteRequestError('validacion', 400, 'Bad Request', 'Argumentos no válidos');
  }
  try {
    const result = await request<unknown>(`/proyectos/${encodeURIComponent(proyectoId)}/asistente/consultas`, {
      method: 'POST', body, signal,
      headers: { 'Cache-Control': 'no-store', ...cabeceraZonaDispositivo() },
    });
    if (!result || typeof result !== 'object' || Array.isArray(result)
      || Object.keys(result).length !== 1 || !('respuesta' in result)
      || typeof result.respuesta !== 'string' || !result.respuesta.trim() || esEstructuraJson(result.respuesta)) {
      throw new AsistenteRequestError('respuesta_invalida', 502, 'InvalidResponse', 'El servidor devolvió una respuesta inesperada.');
    }
    // Texto plano literal, no interpretación/recálculo ni conservación de extras.
    return { respuesta: result.respuesta };
  } catch (error) {
    if (error instanceof Error && error.name === 'AbortError') {
      const cancelled = new Error('Solicitud cancelada.');
      cancelled.name = 'AbortError';
      throw cancelled;
    }
    throw falloSeguro(error);
  }
}

export interface ConsumoAsistente {
  version: 'groq-por-llamada-v2' | 'local-freemium-v1'; unidad: 'tokens_proveedor';
  diaUTC: string; refillEn: string; proveedorActivo: boolean; invocacionDisponible: boolean;
  motivo: string; politicaComercialRatificada: boolean;
  consultas: { limite: number; consumidas: number; saldoEfectivo: number };
  tokens: { limiteUsuarioDia: number; cargadosOReservados: number; realesConfirmados: number;
    totalReal: number | null; incertidumbre: boolean; pendientesOInciertas?: number };
  porInvocacion: { maxProviderRoundtrips: number; deadlineMs: number; inputPorLlamada: number;
    outputPorLlamada: number; inputPorConsulta: number; outputPorConsulta: number;
    reservaMinimaAdmision?: number; saldoEsAdmisionInicial?: boolean };
  disponibilidad?: { alcance: 'ADMISION_NO_AUTORIZACION'; local: { saldoConsultas: number; admisiblePorCuota: boolean };
    remota: { admisible: boolean; motivos: string[] } };
}
const registro = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === 'object' && !Array.isArray(value);
const entero = (value: unknown): value is number => Number.isSafeInteger(value) && (value as number) >= 0;
/** Lectura propia, sin selectores de identidad ni egreso a proveedor. No inventar defaults. */
export async function obtenerConsumoAsistente(signal?: AbortSignal): Promise<ConsumoAsistente> {
  try {
    const v = await request<unknown>('/asistente/consumo', { signal, headers: { 'Cache-Control': 'no-store' } });
    if (!registro(v) || !['groq-por-llamada-v2', 'local-freemium-v1'].includes(v.version as string)
      || v.unidad !== 'tokens_proveedor' || typeof v.diaUTC !== 'string' || typeof v.refillEn !== 'string'
      || typeof v.proveedorActivo !== 'boolean' || typeof v.invocacionDisponible !== 'boolean'
      || typeof v.motivo !== 'string' || typeof v.politicaComercialRatificada !== 'boolean'
      || !registro(v.consultas) || !['limite', 'consumidas', 'saldoEfectivo'].every(k => entero((v.consultas as Record<string, unknown>)[k]))
      || !registro(v.tokens) || !['limiteUsuarioDia', 'cargadosOReservados', 'realesConfirmados'].every(k => entero((v.tokens as Record<string, unknown>)[k]))
      || !(v.tokens.totalReal === null || entero(v.tokens.totalReal)) || typeof v.tokens.incertidumbre !== 'boolean'
      || !registro(v.porInvocacion) || !['maxProviderRoundtrips', 'deadlineMs', 'inputPorLlamada', 'outputPorLlamada', 'inputPorConsulta', 'outputPorConsulta']
        .every(k => entero((v.porInvocacion as Record<string, unknown>)[k]))
      || (v.version === 'groq-por-llamada-v2' && (!['PROVEEDOR_OFF', 'PRESUPUESTO_AGOTADO', 'ADMISION_LOCAL_POSIBLE', 'ADMISION_LOCAL_NO_DISPONIBLE'].includes(v.motivo)
        || v.politicaComercialRatificada !== false || !entero(v.tokens.pendientesOInciertas)
        || !entero(v.porInvocacion.reservaMinimaAdmision) || v.porInvocacion.saldoEsAdmisionInicial !== true))) {
      throw new AsistenteRequestError('respuesta_invalida', 502, 'InvalidResponse', 'No se pudo verificar el consumo.');
    }
    // Una extensión ausente o mal formada no invalida el DTO histórico ni inventa disponibilidad.
    const d = v.disponibilidad;
    if (v.version !== 'groq-por-llamada-v2' || !registro(d) || d.alcance !== 'ADMISION_NO_AUTORIZACION'
      || !registro(d.local) || !entero(d.local.saldoConsultas) || typeof d.local.admisiblePorCuota !== 'boolean'
      || !registro(d.remota) || typeof d.remota.admisible !== 'boolean' || !Array.isArray(d.remota.motivos)
      || !d.remota.motivos.every((x: unknown) => typeof x === 'string')) {
      const { disponibilidad: _ignored, ...historico } = v;
      return historico as unknown as ConsumoAsistente;
    }
    return v as unknown as ConsumoAsistente;
  } catch (error) { throw falloSeguro(error); }
}
