import { useCallback, useState } from 'react';
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, Text, View } from 'react-native';
import { useFocusEffect, useRoute, type RouteProp } from '@react-navigation/native';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { obtenerEspacio } from '../api/espacios';
import { ScreenHeader } from '../components/ScreenHeader';
import { MiembrosEspacioSection } from '../components/MiembrosEspacioSection';
import { InvitarModal } from '../components/InvitarMiembroModal';
import { useSesionInvitaciones } from '../hooks/useInvitaciones';
import { useGuardaContexto } from '../lib/useGuardaContexto';
import { mensajeMiembros } from '../lib/miembrosEspacio';
import type { RootStackParamList } from '../navigation/types';
import { colors } from '../theme/colors';

/** Directorio exclusivo del espacio elegido; no precarga miembros desde proyectos. */
export function MiembrosEspacioScreen() {
  const { params: { espacioId } } = useRoute<RouteProp<RootStackParamList, 'MiembrosEspacio'>>();
  const { sello, vigente } = useSesionInvitaciones();
  const client = useQueryClient();
  const [modalInvitar, setModalInvitar] = useState(false);
  const [adminBloqueado, setAdminBloqueado] = useState(false);
  const guarda = useGuardaContexto(`${espacioId}:${sello?.usuarioId}:${sello?.generation}:${sello?.tokenVersion}`);
  const query = useQuery({ queryKey: ['espacio', espacioId], enabled: !!sello && vigente(), retry: false,
    refetchOnMount: 'always',
    queryFn: async () => {
      if (!vigente()) throw new Error('Sesión no vigente.');
      const data = await obtenerEspacio(espacioId);
      if (!vigente()) throw new Error('Sesión no vigente.');
      return data;
    } });
  const { refetch } = query;
  useFocusEffect(useCallback(() => { if (vigente()) void refetch(); }, [vigente, refetch]));
  const espacio = query.isError || !vigente() ? null : query.data ?? null;
  const esAdmin = !!espacio && espacio.miRol === 'ADMINISTRADOR' && query.isFetchedAfterMount
    && query.isSuccess && !query.isFetching && !adminBloqueado;
  const actualizar = () => {
    const vista = guarda.capturar();
    if (!vigente()) return;
    void client.invalidateQueries({ queryKey: ['miembros-espacio', espacioId] });
    void refetch().then(result => { if (vigente() && vista() && result.isSuccess) setAdminBloqueado(false); });
  };
  return <View className="flex-1 bg-background">
    <ScreenHeader titulo="Miembros" subtitulo={espacio?.nombre} />
    <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 20, paddingBottom: 48 }}
      refreshControl={<RefreshControl refreshing={query.isRefetching} onRefresh={actualizar} tintColor={colors.primary} colors={[colors.primary]} />}>
      {query.isPending && <ActivityIndicator color={colors.primary} />}
      {query.isError && <Text accessibilityLiveRegion="polite" className="mb-3 text-[14px] text-[#8C2F28]">{mensajeMiembros(query.error)}</Text>}
      <Pressable accessibilityRole="button" accessibilityLabel="Actualizar miembros" onPress={actualizar}
        disabled={query.isFetching} className="mb-3 min-h-[48px] justify-center">
        <Text className="font-semibold text-primary">Actualizar</Text>
      </Pressable>
      {espacio && <MiembrosEspacioSection key={`${espacioId}:${sello?.usuarioId}:${sello?.generation}:${sello?.tokenVersion}`}
        espacioId={espacioId} espacio={espacio} esAdmin={esAdmin}
        onInvitar={() => setModalInvitar(true)} onRevocarAdmin={() => setAdminBloqueado(true)} />}
    </ScrollView>
    {modalInvitar && <InvitarModal key={`${espacioId}:${sello?.usuarioId}:${sello?.generation}:${sello?.tokenVersion}`}
      visible permitido={esAdmin} espacioId={espacioId} espacioNombre={espacio?.nombre ?? ''}
      onCerrar={() => setModalInvitar(false)} />}
  </View>;
}
