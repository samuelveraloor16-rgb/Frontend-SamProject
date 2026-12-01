/** B1: transporte preparado, deliberadamente sin importación desde UI/Host.
 * CONTRATO_API §19 / frontera17B2. Sin historial, cuota local, retries ni logs.
 */
import { ApiRequestError, request } from './client';

export interface ConsultaAsistente { pregunta: string }
export interface RespuestaAsistente { respuesta: string }
export type TipoErrorAsistente = 'validacion' | 'no_autenticado' | 'no_encontrado'
  | 'desactivado' | 'limite' | 'no_disponible' | 'interno' | 'red'
  | 'sesion_cambiada' | 'respuesta_invalida';

/** Solo datos seguros: jamás conservar error/cause/body/headers crudos. */
export class AsistenteRequestError extends ApiRequestError {
  constructor(readonly tipo: TipoErrorAsistente, status: number, error: string,
    mensaje: string, retryAfterSeconds: number | null = null) {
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
      case 403: return new AsistenteRequestError('desactivado', 403, 'Forbidden', 'Asistente desactivado');
      case 404: return new AsistenteRequestError('no_encontrado', 404, 'Not Found', 'Recurso no encontrado');
      // No distinguir cuota diaria de throttle por mensajes del servidor.
      case 429: return new AsistenteRequestError('limite', 429, 'Too Many Requests',
        'Límite de consultas alcanzado. Espera antes de volver a intentarlo.', error.retryAfterSeconds);
      case 503: return new AsistenteRequestError('no_disponible', 503, 'Service Unavailable', 'Servicio no disponible');
      case 500: return new AsistenteRequestError('interno', 500, 'Internal Server Error', 'No se pudo completar la solicitud');
      case 0: return error.error === 'SessionChanged'
        ? new AsistenteRequestError('sesion_cambiada', 0, 'SessionChanged', 'La sesión de esta solicitud ya no está vigente.')
        : new AsistenteRequestError('red', 0, 'NetworkError', 'No pudimos completar la consulta. Revisa tu conexión.');
    }
  }
  return new AsistenteRequestError('respuesta_invalida', 502, 'InvalidResponse', 'El servidor devolvió una respuesta inesperada.');
}

/** Una llamada explícita = un POST. No montar aún en acciones/compositor/Host.
 * La sesión global y su invalidación401 son exclusivamente las de request().
 * Cancelar/perder respuesta no implica reembolso ni autoriza replay automático.
 */
export async function consultarAsistente(proyectoId: string, consulta: ConsultaAsistente,
  signal?: AbortSignal): Promise<RespuestaAsistente> {
  if (typeof proyectoId !== 'string' || !proyectoId || !consulta
    || typeof consulta.pregunta !== 'string' || !consulta.pregunta.trim() || consulta.pregunta.length > 2000) {
    throw new AsistenteRequestError('validacion', 400, 'Bad Request', 'Argumentos no válidos');
  }
  try {
    const result = await request<unknown>(`/proyectos/${encodeURIComponent(proyectoId)}/asistente/consultas`, {
      method: 'POST', body: { pregunta: consulta.pregunta }, signal,
      headers: { 'Cache-Control': 'no-store' },
    });
    if (!result || typeof result !== 'object' || Array.isArray(result)
      || Object.keys(result).length !== 1 || !('respuesta' in result)
      || typeof result.respuesta !== 'string' || !result.respuesta.trim()) {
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
