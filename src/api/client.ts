/**
 * Cliente HTTP tipado sobre la API de SamProject (CONTRATO_API.md v1.1).
 *
 * - Base URL: `${API_BASE_URL}` (ver ./config.ts); rutas bajo /api/v1.
 * - Auth: `Authorization: Bearer <accessToken>` automático salvo `auth: false`.
 * - Errores: lanza `ApiRequestError` con statusCode/mensajes siempre.
 * - Listas paginadas: envelope `{ datos, meta }` (ver ./types.ts).
 *
 * La app NO calcula métricas: los números vienen del backend.
 */
import { API_BASE_URL } from './config';
import { getToken, getTokenVersion } from './tokenStorage';
import type { ApiErrorBody } from './types';

/** Error normalizado de la API. `statusCode: 0` = sin conexión con el servidor. */
export class ApiRequestError extends Error {
  readonly statusCode: number;
  readonly error: string;
  /** Mensajes aplanados del backend (string[] en validación, string en negocio). */
  readonly mensajes: string[];
  /** Solo 429: segundos indicados por el servidor; null si faltan/no son válidos. */
  readonly retryAfterSeconds: number | null;

  constructor(statusCode: number, error: string, mensajes: string[], retryAfterSeconds: number | null = null) {
    super(mensajes.join(' '));
    this.name = 'ApiRequestError';
    this.statusCode = statusCode;
    this.error = error;
    this.mensajes = mensajes;
    this.retryAfterSeconds = retryAfterSeconds;
  }

  get esErrorDeRed(): boolean {
    return this.statusCode === 0;
  }
}

/** Una escritura sin confirmación no debe repetirse automáticamente. */
export function esEscrituraIncierta(error: unknown): boolean {
  return !(error instanceof ApiRequestError) || error.statusCode === 0 || error.statusCode === 408 || error.statusCode >= 500;
}

/** Se invoca cuando el backend responde 401 (token inválido/expirado/versión). */
let authContext: { handler: () => void; captureOrigin?: () => (() => boolean) } | null = null;
export function setUnauthorizedHandler(handler: (() => void) | null, captureOrigin?: () => (() => boolean)): void {
  // Identidad propia por registro: un request viejo no puede adoptar otro Provider.
  authContext = handler ? { handler, captureOrigin } : null;
}

type RequestOptions = {
  /** Credencial capturada: no consulta ni invalida la sesión global. */
  bearer?: string;
  method?: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';
  body?: unknown;
  /** false para endpoints públicos (registro, login, recuperar, restablecer). */
  auth?: boolean;
  signal?: AbortSignal;
  /** Cabeceras adicionales; la autenticación sigue gestionada por este cliente. */
  headers?: Record<string, string>;
  /** Metadatos de una respuesta exitosa, sin cambiar el valor retornado. */
  onResponseHeaders?: (headers: Headers) => void;
  /** Código HTTP exitoso, tras comprobar que la sesión de origen sigue vigente. */
  onResponseStatus?: (status: number) => void;
};

function normalizarMensajes(body: ApiErrorBody | undefined, fallback: string): string[] {
  if (!body) return [fallback];
  const msg = body.message;
  if (Array.isArray(msg)) return msg.length > 0 ? msg : [fallback];
  if (typeof msg === 'string' && msg.trim().length > 0) return [msg];
  return [fallback];
}

async function parseErrorBody(res: Response): Promise<ApiErrorBody | undefined> {
  try {
    const text = await res.text();
    if (!text) return undefined;
    return JSON.parse(text) as ApiErrorBody;
  } catch {
    return undefined;
  }
}

export async function request<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const { method = 'GET', body, auth = true, signal } = options;

  const headers: Record<string, string> = { ...options.headers, Accept: 'application/json' };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const token = auth ? (options.bearer ?? getToken()) : null;
  const tokenVersion = getTokenVersion();
  const origin = auth && options.bearer === undefined ? authContext : null;
  const isOriginCurrent = origin?.captureOrigin?.();
  const current = () => tokenVersion === getTokenVersion()
    && origin === authContext && (isOriginCurrent?.() ?? true);
  const requireCurrent = () => {
    if (auth && options.bearer === undefined && !current()) {
      throw new ApiRequestError(0, 'SessionChanged', ['La sesión de esta solicitud ya no está vigente.']);
    }
  };
  if (auth) {
    if (token) headers.Authorization = `Bearer ${token}`;
  }

  let res: Response;
  try {
    res = await fetch(`${API_BASE_URL}${path}`, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal,
    });
  } catch (error) {
    if (error instanceof Error && error.name === 'AbortError') throw error;
    throw new ApiRequestError(
      0,
      'NetworkError',
      ['No pudimos conectar con el servidor. Revisa tu conexión e inténtalo de nuevo.'],
    );
  }

  // 401 autenticado es suficiente al recibir cabeceras: el cuerpo puede no
  // llegar nunca. No confiar en una respuesta ya cancelada ni de otra sesión.
  if (res.status === 401) {
    if (signal?.aborted) {
      const error = new Error('Solicitud cancelada.');
      error.name = 'AbortError';
      throw error;
    }
    if (auth && options.bearer === undefined && token && current()) origin?.handler();
    throw new ApiRequestError(401, 'Unauthorized', ['No autorizado.']);
  }

  if (res.status === 204) { requireCurrent(); return undefined as T; }

  if (!res.ok) {
    // No inferir cuota ni fecha con el reloj cliente. El contrato usa delta-seconds.
    const retryAfter = res.status === 429 ? res.headers.get('Retry-After') : null;
    const seconds = retryAfter !== null && /^\d+$/.test(retryAfter) ? Number(retryAfter) : NaN;
    const errorBody = await parseErrorBody(res);
    throw new ApiRequestError(
      res.status,
      errorBody?.error ?? 'Error',
      normalizarMensajes(errorBody, `Error ${res.status} al contactar el servidor.`),
      Number.isSafeInteger(seconds) && seconds >= 0 ? seconds : null,
    );
  }

  let text: string;
  requireCurrent();
  options.onResponseStatus?.(res.status);
  options.onResponseHeaders?.(res.headers);
  try { text = await res.text(); } catch {
    throw new ApiRequestError(0, 'NetworkError', ['No se pudo completar la respuesta. Revisa tu conexión.']);
  }
  requireCurrent();
  if (!text) return undefined as T;
  try {
    return JSON.parse(text) as T;
  } catch {
    throw new ApiRequestError(502, 'InvalidJson', ['El servidor devolvió una respuesta inesperada.']);
  }
}

/** Mensaje amigable único para mostrar en la UI ante un error de API. */
export function textoDeErrorSeguro(mensaje: string, respaldo = 'No se pudo completar la operación. Inténtalo de nuevo.'): string {
  const tecnico = /[{}]|\b[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}\b|\beyJ[\w-]+\.[\w-]+\.|Bearer\s|https?:\/\/|\/api\/|\b(?:Prisma|SQL|SELECT|INSERT|UPDATE|DELETE|statusCode|stack|undefined|null|TypeError|InternalServerError|JWT|token|password|must be|should not|is required)\b|\bat\s+\S+\s*\(|[A-Z]:\\/i;
  return !mensaje.trim() || mensaje.length > 500 || tecnico.test(mensaje) ? respaldo : mensaje;
}
export function mensajeDeError(error: unknown, respaldo = 'Algo salió mal. Inténtalo de nuevo.'): string {
  if (error instanceof ApiRequestError) {
    if (error.statusCode === 429) {
      return 'Demasiados intentos. Espera un minuto e inténtalo de nuevo.';
    }
    if (error.statusCode >= 500) return 'El servidor no está disponible. Inténtalo de nuevo.';
    const alternativo = error.statusCode === 401 ? 'Tu sesión terminó. Inicia sesión de nuevo.'
      : error.statusCode === 403 ? 'No tienes permiso para realizar esta acción.'
        : error.statusCode === 404 ? 'Este elemento ya no está disponible. Actualiza la pantalla.'
          : error.statusCode === 400 ? 'Revisa los datos e inténtalo de nuevo.' : respaldo;
    return textoDeErrorSeguro(error.mensajes.join('\n'), alternativo);
  }
  return respaldo;
}
