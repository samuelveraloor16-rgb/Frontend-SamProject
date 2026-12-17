import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, Text, View } from 'react-native';
import { ApiRequestError, mensajeDeError } from '../api/client';
import { obtenerEstadoVerificacionCorreo, solicitarVerificacionCorreo, type EstadoVerificacionCorreo } from '../api/verificacionCorreo';
import { useAuth } from '../auth/AuthContext';
import { formatFechaHora, parseInstante } from '../lib/fechas';
import { ErrorBanner } from './ErrorBanner';
import { PrimaryButton } from './PrimaryButton';

export function VerificacionCorreoSection({ email, revision }: { email: string; revision: number }) {
  const { capturarSesion, esSesionActual } = useAuth();
  const [estado, setEstado] = useState<EstadoVerificacionCorreo | null>(null);
  const [cargando, setCargando] = useState(true);
  const [solicitando, setSolicitando] = useState(false);
  const [solicitado, setSolicitado] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [mensaje, setMensaje] = useState<string | null>(null);
  const ciclo = useRef(0);
  const fechaVerificada = estado?.verificado && parseInstante(estado.verificadoEn)
    ? formatFechaHora(estado.verificadoEn)
    : null;

  const cargar = useCallback(async () => {
    const sello = capturarSesion();
    if (!sello) return;
    const actual = ++ciclo.current;
    setCargando(true); setEstado(null); setError(null); setMensaje(null); setSolicitado(false);
    try {
      const resultado = await obtenerEstadoVerificacionCorreo();
      if (actual !== ciclo.current || !esSesionActual(sello)) return;
      if (resultado.email !== email) {
        setEstado(null);
        setError('No se pudo confirmar el estado del correo actual. Actualiza la pantalla.');
        return;
      }
      setEstado(resultado);
    } catch (cause) {
      if (actual === ciclo.current && esSesionActual(sello)) {
        setError(mensajeDeError(cause, 'No se pudo consultar la verificación. Revisa tu conexión.'));
      }
    } finally {
      if (actual === ciclo.current && esSesionActual(sello)) setCargando(false);
    }
  }, [capturarSesion, email, esSesionActual]);

  useEffect(() => {
    let activo = true;
    void Promise.resolve().then(() => { if (activo) void cargar(); });
    return () => { activo = false; ciclo.current++; }; // eslint-disable-line react-hooks/exhaustive-deps
  }, [cargar, revision]);

  async function solicitar() {
    const sello = capturarSesion();
    if (!sello || solicitando) return;
    const actual = ciclo.current;
    setSolicitando(true); setError(null); setMensaje(null);
    try {
      const resultado = await solicitarVerificacionCorreo();
      if (actual !== ciclo.current || !esSesionActual(sello)) return;
      setSolicitado(true);
      setMensaje(resultado.mensaje);
    } catch (cause) {
      if (actual !== ciclo.current || !esSesionActual(sello)) return;
      setError(cause instanceof ApiRequestError && cause.statusCode === 429
        ? 'Alcanzaste el límite de solicitudes. Espera antes de reenviar el enlace.'
        : mensajeDeError(cause, 'No se pudo solicitar el enlace. Revisa tu conexión.'));
    } finally {
      if (actual === ciclo.current && esSesionActual(sello)) setSolicitando(false);
    }
  }

  return <View className="mt-2 mb-6 rounded-2xl border border-secondary bg-white px-4 py-4">
    <Text accessibilityRole="header" className="text-[18px] font-semibold text-primary">Verificación del correo</Text>
    <Text className="mt-1 text-[14px] leading-5 text-text">Es opcional y no limita el acceso a SamProject.</Text>
    {cargando ? <View className="mt-4 flex-row items-center gap-2"><ActivityIndicator color="#245B4A" /><Text className="text-text">Consultando estado…</Text></View> : null}
    {!cargando && estado ? <View className={`mt-4 self-start rounded-full px-3 py-2 ${estado.verificado ? 'bg-secondary' : 'bg-[#F3EED8]'}`}>
      <Text accessibilityLiveRegion="polite" className="font-semibold text-text">{estado.verificado ? 'Verificado' : 'Pendiente'}</Text>
    </View> : null}
    {fechaVerificada ? <Text className="mt-2 text-[14px] text-text">Verificado el {fechaVerificada}</Text> : null}
    <ErrorBanner mensaje={error} />
    {mensaje ? <Text accessibilityLiveRegion="polite" className="mt-3 text-[14px] leading-5 text-text">{mensaje}</Text> : null}
    {!cargando && !estado ? <Pressable accessibilityRole="button" onPress={() => void cargar()} style={{ minHeight: 48, justifyContent: 'center' }}><Text className="font-semibold text-primary underline">Reintentar consulta</Text></Pressable> : null}
    {!cargando && estado && !estado.verificado ? <View className="mt-4"><PrimaryButton titulo={solicitado ? 'Reenviar enlace' : 'Enviar enlace'} onPress={() => void solicitar()} cargando={solicitando} /></View> : null}
  </View>;
}
