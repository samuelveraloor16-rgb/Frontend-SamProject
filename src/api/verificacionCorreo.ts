import { ApiRequestError, request } from './client';

export type EstadoVerificacionCorreo = { email: string; verificado: boolean; verificadoEn: string | null };
type MensajeVerificacion = { mensaje: string };

function esRegistro(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function validarEstado(value: unknown): EstadoVerificacionCorreo {
  if (!esRegistro(value) || typeof value.email !== 'string' || typeof value.verificado !== 'boolean'
      || !(value.verificadoEn === null || typeof value.verificadoEn === 'string')) {
    throw new ApiRequestError(502, 'InvalidResponse', ['El servidor devolvió un estado de verificación inesperado.']);
  }
  return { email: value.email, verificado: value.verificado, verificadoEn: value.verificadoEn };
}

function validarMensaje(value: unknown): MensajeVerificacion {
  if (!esRegistro(value) || typeof value.mensaje !== 'string' || !value.mensaje.trim()) {
    throw new ApiRequestError(502, 'InvalidResponse', ['El servidor devolvió una respuesta inesperada.']);
  }
  return { mensaje: value.mensaje };
}

export async function obtenerEstadoVerificacionCorreo(): Promise<EstadoVerificacionCorreo> {
  return validarEstado(await request<unknown>('/perfil/correo/verificacion'));
}

export async function solicitarVerificacionCorreo(): Promise<MensajeVerificacion> {
  return validarMensaje(await request<unknown>('/perfil/correo/verificacion/solicitar', { method: 'POST' }));
}

export async function confirmarVerificacionCorreo(token: string): Promise<MensajeVerificacion> {
  if (!/^[a-f0-9]{64}$/.test(token)) {
    throw new ApiRequestError(400, 'BadRequest', ['El enlace de verificación es inválido o ha caducado']);
  }
  return validarMensaje(await request<unknown>('/perfil/correo/verificacion/confirmar', {
    method: 'POST', body: { token }, auth: false,
  }));
}
