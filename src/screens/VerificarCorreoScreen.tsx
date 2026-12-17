import { useEffect, useState } from 'react';
import { ActivityIndicator, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ApiRequestError } from '../api/client';
import { confirmarVerificacionCorreo, obtenerEstadoVerificacionCorreo } from '../api/verificacionCorreo';
import { useAuth } from '../auth/AuthContext';
import { PrimaryButton } from '../components/PrimaryButton';
import type { VerifyEmailLinkState } from '../lib/verifyEmailLink';

type Resultado = 'procesando' | 'exito' | 'invalido' | 'limite' | 'offline' | 'sesion' | 'error';

export function VerificarCorreoScreen({ enlace, consumir, cerrar }: {
  enlace: VerifyEmailLinkState;
  consumir: (id: number) => string | null;
  cerrar: (id: number) => void;
}) {
  const { capturarSesion, esSesionActual } = useAuth();
  const [resultado, setResultado] = useState<Resultado>(enlace.token ? 'procesando' : 'invalido');

  useEffect(() => {
    let activo = true;
    const token = consumir(enlace.id);
    if (!token) return () => { activo = false; };
    const sello = capturarSesion();
    void confirmarVerificacionCorreo(token).then(async () => {
      if (!activo) return;
      if (sello && !esSesionActual(sello)) { setResultado('sesion'); return; }
      setResultado('exito');
      if (sello && esSesionActual(sello)) {
        try { await obtenerEstadoVerificacionCorreo(); } catch { /* El POST ya quedó confirmado. */ }
      }
    }).catch(cause => {
      if (!activo) return;
      if (sello && !esSesionActual(sello)) { setResultado('sesion'); return; }
      if (cause instanceof ApiRequestError && cause.statusCode === 400) setResultado('invalido');
      else if (cause instanceof ApiRequestError && cause.statusCode === 429) setResultado('limite');
      else if (cause instanceof ApiRequestError && cause.statusCode === 0) setResultado('offline');
      else setResultado('error');
    });
    return () => { activo = false; };
  }, [capturarSesion, consumir, enlace.id, esSesionActual]);

  const copy = resultado === 'exito'
    ? ['Correo verificado', 'La dirección quedó verificada correctamente.']
    : resultado === 'invalido'
      ? ['Enlace no válido', 'El enlace es inválido, ya fue usado o caducó. Solicita uno nuevo desde Perfil.']
      : resultado === 'limite'
        ? ['Demasiados intentos', 'Espera un minuto antes de abrir otro enlace de verificación.']
        : resultado === 'offline'
          ? ['Sin conexión', 'No se pudo confirmar el enlace. Revisa tu conexión antes de solicitar uno nuevo.']
          : resultado === 'sesion'
            ? ['La sesión cambió', 'Consulta el estado del correo desde el Perfil de la sesión actual.']
          : resultado === 'error'
            ? ['No se pudo verificar', 'El servidor no está disponible. Consulta el estado desde Perfil antes de solicitar otro enlace.']
            : ['Verificando correo', 'Estamos confirmando el enlace de forma segura.'];

  return <SafeAreaView style={{ flex: 1, backgroundColor: '#F7F8F5' }}>
    <View className="flex-1 justify-center px-6">
      <View className="rounded-2xl border border-secondary bg-white px-5 py-6">
        {resultado === 'procesando' ? <ActivityIndicator color="#245B4A" size="large" /> : null}
        <Text accessibilityRole="header" style={{ fontFamily: 'Georgia' }} className="mt-4 text-[28px] text-primary">{copy[0]}</Text>
        <Text accessibilityLiveRegion="polite" className="mt-3 mb-6 text-[15px] leading-6 text-text">{copy[1]}</Text>
        {resultado !== 'procesando' ? <PrimaryButton titulo="Continuar" onPress={() => cerrar(enlace.id)} /> : null}
      </View>
    </View>
  </SafeAreaView>;
}
