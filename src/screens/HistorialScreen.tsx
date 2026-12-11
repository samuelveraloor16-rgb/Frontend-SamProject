import { useEffect, useState } from 'react';
import { ActivityIndicator, FlatList, Text, View } from 'react-native';
import { useIsFocused, useRoute, type RouteProp } from '@react-navigation/native';
import { useInfiniteQuery, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '../auth/AuthContext';
import type { RootStackParamList } from '../navigation/types';
import type { RecursoHistorial } from '../api/historial';
import { historialDenegado, historialKey, historialLecturaOptions, mensajeHistorial, presentarRegistro } from '../lib/historialLectura';
import { formatFechaCorta } from '../lib/format';
import { ScreenHeader } from '../components/ScreenHeader';
import { PrimaryButton } from '../components/PrimaryButton';
import { colors } from '../theme/colors';

export function HistorialScreen() {
  const { params } = useRoute<RouteProp<RootStackParamList, 'Historial'>>();
  const auth = useAuth(), sello = auth.capturarSesion();
  const focused = useIsFocused();
  const sesion = sello ? `${sello.usuarioId}:${sello.generation}:${sello.tokenVersion}` : '';
  return <View className="flex-1 bg-background">
    <ScreenHeader titulo={params.tipo === 'proyecto' ? 'Historial del proyecto' : 'Historial de la tarea'} />
    {focused && sello ? <HistorialContenido key={`${params.tipo}:${params.id}:${sesion}`} recurso={params} sesion={sesion} vigente={() => auth.esSesionActual(sello)} /> : null}
  </View>;
}

/** Se desmonta al perder foco: cancela la lectura y descarta páginas efímeras. */
export function HistorialContenido({ recurso, sesion, vigente }: { recurso: RecursoHistorial; sesion: string; vigente: () => boolean }) {
  const client = useQueryClient();
  const [accesoPerdido, setAccesoPerdido] = useState(false);
  const query = useInfiniteQuery({ ...historialLecturaOptions(recurso, sesion, vigente, () => setAccesoPerdido(true)), enabled: !accesoPerdido });
  const denegado = accesoPerdido || historialDenegado(query.error);
  useEffect(() => {
    if (denegado) {
      client.removeQueries({ queryKey: historialKey(recurso, sesion), exact: true });
    }
  }, [client, denegado, recurso, sesion]);
  const ocupado = query.isFetching;
  const actualizar = () => { if (!ocupado) void client.resetQueries({ queryKey: historialKey(recurso, sesion), exact: true }); };
  // Un fallo de reautorización o de una página no presenta caché como lectura válida.
  const registros = denegado || query.isError || query.isPending || (ocupado && !query.isFetchingNextPage) ? [] : query.data?.pages.flatMap(p => p.datos) ?? [];
  return <FlatList
    data={registros} keyExtractor={r => r.id} contentContainerStyle={{ padding: 20, paddingBottom: 40 }}
    refreshing={ocupado && !query.isFetchingNextPage} onRefresh={denegado ? undefined : actualizar}
    ListHeaderComponent={<View className="mb-4">
      <Text className="mb-4 text-[14px] leading-5 text-text">Cambios registrados en los últimos 180 días. Solo lectura, también en proyectos archivados. No incluye cambios antiguos sin registro.</Text>
      {!denegado ? <PrimaryButton titulo="Actualizar historial" onPress={actualizar} deshabilitado={ocupado} /> : null}
    </View>}
    renderItem={({ item }) => {
      const vista = presentarRegistro(item);
      return <View className="border-b border-secondary py-4">
        <Text className="text-[16px] font-semibold leading-6 text-primary">{vista.titulo}</Text>
        <Text className="mt-1 text-[14px] leading-5 text-text">{formatFechaCorta(item.creadoEn)}</Text>
        <Text className="mt-1 text-[14px] leading-5 text-text">{vista.actor}</Text>
        {vista.detalle ? <Text className="mt-2 text-[14px] leading-5 text-text">{vista.detalle}</Text> : null}
      </View>;
    }}
    ListEmptyComponent={denegado ? <Text accessibilityLiveRegion="polite" className="py-4 text-[14px] leading-5 text-text">Este historial ya no está disponible o no tienes acceso.</Text>
      : query.isPending || ocupado ? <ActivityIndicator color={colors.primary} accessibilityLabel="Cargando historial" />
        : !query.isError ? <Text accessibilityLiveRegion="polite" className="py-4 text-[14px] leading-5 text-text">No hay cambios registrados en este período.</Text> : undefined}
    ListFooterComponent={<View className="mt-4">
      {!denegado && query.isError ? <Text accessibilityLiveRegion="polite" className="mb-4 text-[14px] leading-5 text-text">{mensajeHistorial(query.error)}</Text> : null}
      {!denegado && !query.isError && query.hasNextPage ? <PrimaryButton titulo="Cargar más cambios" cargando={query.isFetchingNextPage} deshabilitado={ocupado}
        onPress={() => { if (!ocupado) void query.fetchNextPage({ cancelRefetch: false }); }} /> : null}
    </View>}
  />;
}
