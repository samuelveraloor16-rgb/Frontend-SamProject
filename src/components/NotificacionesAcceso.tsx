import { useCallback } from 'react';
import { Pressable, Text } from 'react-native';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '../auth/AuthContext';
import { obtenerTotalNotificacionesPendientes } from '../api/notificaciones';
import { useRefrescoNotificaciones } from '../hooks/useRefrescoNotificaciones';

/** Indicador de la bandeja interna; nunca badge del SO ni promesa de push. */
export function NotificacionesAcceso({ abrir }: { abrir: () => void }) {
  const auth = useAuth();
  const sello = auth.capturarSesion();
  const usuarioId = sello?.usuarioId, tokenVersion = sello?.tokenVersion, generation = sello?.generation;
  const { esSesionActual } = auth;
  const vigente = useCallback(() => esSesionActual(usuarioId !== undefined && tokenVersion !== undefined && generation !== undefined
    ? { usuarioId, tokenVersion, generation } : null), [usuarioId, tokenVersion, generation, esSesionActual]);
  if (!sello) return null;
  return <AccesoSesion key={`${sello.usuarioId}:${sello.tokenVersion}:${sello.generation}`}
    contexto={`${sello.usuarioId}:${sello.tokenVersion}:${sello.generation}`}
    vigente={vigente} abrir={abrir} />;
}

function AccesoSesion({ contexto, vigente, abrir }: { contexto: string; vigente: () => boolean; abrir: () => void }) {
  const client = useQueryClient();
  const query = useQuery({ queryKey: ['notificaciones-pendientes', contexto], enabled: false,
    retry: false, gcTime: 0, refetchOnWindowFocus: false,
    queryFn: async ({ signal }) => {
      if (!vigente()) throw new Error('Sesión no vigente');
      const total = await obtenerTotalNotificacionesPendientes(signal);
      if (!vigente()) throw new Error('Sesión no vigente');
      return total;
    } });
  const { refetch } = query;
  useRefrescoNotificaciones(useCallback(() => { if (vigente()) void refetch(); }, [refetch, vigente]),
    useCallback(() => { void client.cancelQueries({ queryKey: ['notificaciones-pendientes', contexto], exact: true }); }, [client, contexto]));
  const texto = query.isError ? 'Pendientes: no se pudo consultar el total. Abre para reintentar.'
    : query.isFetching || query.data === undefined ? 'Consultando notificaciones pendientes…'
      : `Pendientes: ${query.data}`;
  return <Pressable accessibilityRole="button" accessibilityLabel={`Notificaciones. ${texto}`}
    onPress={abrir} style={{ minHeight: 44, justifyContent: 'center', alignSelf: 'flex-start' }}>
    <Text className="text-primary font-semibold underline">Notificaciones</Text>
    <Text accessibilityLiveRegion="polite" className="text-text text-[13px]">{texto}</Text>
  </Pressable>;
}
