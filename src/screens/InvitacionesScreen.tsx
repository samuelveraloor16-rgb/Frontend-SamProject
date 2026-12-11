import { useRef, useState, useSyncExternalStore } from 'react';
import { ActivityIndicator, Alert, Pressable, RefreshControl, ScrollView, Text, View } from 'react-native';
import { useQueryClient } from '@tanstack/react-query';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { RootStackParamList } from '../navigation/types';
import { ScreenHeader } from '../components/ScreenHeader';
import { aceptarInvitacionInterna, rechazarInvitacionInterna, type BandejaInvitaciones, type InvitacionInterna } from '../api/invitaciones';
import { useListaInvitaciones, useOperacionInvitacion } from '../hooks/useInvitaciones';
import { mensajeInvitacion, refrescarTrasInvitacion } from '../lib/invitaciones';
import { colors } from '../theme/colors';
import { formatFechaHora, zonaDispositivo } from '../lib/fechas';

export function InvitacionesScreen() {
  const [bandeja, setBandeja] = useState<BandejaInvitaciones>('recibidas');
  const [pagina, setPagina] = useState(1);
  return <InvitacionesLista key={bandeja} bandeja={bandeja} pagina={pagina} setPagina={setPagina}
    cambiar={b => { setPagina(1); setBandeja(b); }} />;
}
function InvitacionesLista({ bandeja, pagina, setPagina, cambiar }: {
  bandeja: BandejaInvitaciones; pagina: number; setPagina: (p: number) => void; cambiar: (b: BandejaInvitaciones) => void;
}) {
  const query = useListaInvitaciones(bandeja, pagina), client = useQueryClient();
  const nav = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const operation = useOperacionInvitacion(query.vigente);
  const state = useSyncExternalStore(operation.subscribe, operation.getSnapshot);
  const [espacioAceptado, setEspacioAceptado] = useState<string | null>(null);
  const confirmando = useRef(false);
  const refrescar = async (id?: string) => {
    if (query.sello) await refrescarTrasInvitacion(client, query.sello, query.vigente, id);
  };
  const confirmar = (inv: InvitacionInterna, aceptar: boolean) => {
    if (!query.vigente() || state.pendiente || confirmando.current) return;
    confirmando.current = true;
    let resuelta = false;
    Alert.alert(aceptar ? '¿Aceptar invitación?' : '¿Rechazar invitación?',
      aceptar ? `Te unirás al espacio «${inv.espacio.nombre}» con el rol indicado. No se te añadirá automáticamente a proyectos.`
        : `No te unirás al espacio «${inv.espacio.nombre}».`, [
        { text: 'Cancelar', style: 'cancel', onPress: () => { confirmando.current = false; } },
        { text: aceptar ? 'Aceptar' : 'Rechazar', style: aceptar ? 'default' : 'destructive', onPress: () => {
          if (resuelta) return;
          resuelta = true; confirmando.current = false;
          if (aceptar) void operation.ejecutar(() => aceptarInvitacionInterna(inv.id), async result => {
            if (!query.vigente()) return;
            setEspacioAceptado(result.espacio.id);
            await refrescar(result.espacio.id);
          }, 'Invitación aceptada. Tu espacio ya está disponible en Inicio.', () => refrescar());
          else void operation.ejecutar(() => rechazarInvitacionInterna(inv.id), () => refrescar(),
            'Invitación rechazada. No te has unido al espacio.', () => refrescar());
        } },
      ], { cancelable: true, onDismiss: () => { confirmando.current = false; } });
  };
  const datos = query.isError ? [] : query.data?.datos ?? [];
  return <View className="flex-1 bg-background">
    <ScreenHeader titulo="Invitaciones" subtitulo="Colabora en espacios de trabajo" />
    <ScrollView contentContainerStyle={{ padding: 20, paddingBottom: 48 }}
      refreshControl={<RefreshControl refreshing={query.isRefetching} onRefresh={() => { void query.refetch(); }} tintColor={colors.primary} />}>
      <View className="mb-4 flex-row gap-3">
        {(['recibidas', 'enviadas'] as const).map(b => <Pressable key={b} accessibilityRole="button"
          accessibilityState={{ selected: bandeja === b, disabled: state.pendiente }} disabled={state.pendiente}
          onPress={() => cambiar(b)} className={`min-h-[48px] flex-1 items-center justify-center rounded-xl border border-primary ${bandeja === b ? 'bg-primary' : 'bg-background'}`}>
          <Text className={`font-semibold ${bandeja === b ? 'text-white' : 'text-primary'}`}>{b === 'recibidas' ? 'Recibidas' : 'Enviadas'}</Text>
        </Pressable>)}
      </View>
      <Text className="mb-3 text-[14px] leading-5 text-text">Solo se muestran invitaciones pendientes vigentes. No se envían correos externos. Actualiza aquí o vuelve a esta pantalla para comprobar cambios.</Text>
      <Text className="mb-3 text-[13px] text-text">Horario: {zonaDispositivo()}</Text>
      {bandeja === 'enviadas' && <Text className="mb-3 text-[14px] text-text">Verás las que enviaste en espacios donde sigues siendo administrador.</Text>}
      <Pressable accessibilityRole="button" accessibilityLabel="Actualizar invitaciones" onPress={() => { void query.refetch(); }} className="mb-3 min-h-[48px] justify-center">
        <Text className="font-semibold text-primary">Actualizar invitaciones</Text>
      </Pressable>
      {state.mensaje !== '' && <Text accessibilityLiveRegion="polite" className="mb-3 text-[14px] text-text">{state.mensaje}</Text>}
      {espacioAceptado && <Pressable accessibilityRole="button" onPress={() => { if (query.vigente()) nav.navigate('Espacio', { espacioId: espacioAceptado }); }} className="mb-4 min-h-[48px] justify-center">
        <Text className="font-semibold text-primary">Abrir espacio aceptado</Text>
      </Pressable>}
      {query.isPending ? <ActivityIndicator accessibilityLabel="Cargando invitaciones" color={colors.primary} />
        : query.isError ? <Text accessibilityLiveRegion="polite" className="mb-3 text-[14px] text-text">No pudimos cargar las invitaciones. {mensajeInvitacion(query.error)}</Text>
          : datos.length === 0 ? <Text className="py-6 text-[16px] text-text">{pagina === 1 ? 'No tienes invitaciones pendientes en esta bandeja.' : 'Ya no hay invitaciones en esta página. Vuelve a la anterior o actualiza.'}</Text> : null}
      {datos.map(inv => <View key={inv.id} className="mb-3 rounded-2xl border border-secondary bg-white px-4 py-4">
        <Text className="text-[18px] font-semibold text-primary">{inv.espacio.nombre}</Text>
        <Text className="mt-2 text-[14px] text-text">Rol: {inv.rol === 'ADMINISTRADOR' ? 'Administrador' : 'Miembro'}</Text>
        {bandeja === 'enviadas' && <Text className="mt-1 text-[14px] text-text">Para: {inv.email}</Text>}
        <Text className="mt-1 text-[13px] text-text">Pendiente · Vence el {formatFechaHora(inv.expiraEn)}</Text>
        {bandeja === 'recibidas' && <View className="mt-3 flex-row gap-3">
          <Pressable accessibilityRole="button" accessibilityLabel={`Aceptar invitación a ${inv.espacio.nombre}`} disabled={state.pendiente || query.isFetching}
            onPress={() => confirmar(inv, true)} className="min-h-[48px] flex-1 items-center justify-center rounded-xl bg-primary px-3"><Text className="font-semibold text-white">Aceptar</Text></Pressable>
          <Pressable accessibilityRole="button" accessibilityLabel={`Rechazar invitación a ${inv.espacio.nombre}`} disabled={state.pendiente || query.isFetching}
            onPress={() => confirmar(inv, false)} className="min-h-[48px] flex-1 items-center justify-center rounded-xl border border-primary px-3"><Text className="font-semibold text-primary">Rechazar</Text></Pressable>
        </View>}
      </View>)}
      {state.pendiente && <ActivityIndicator accessibilityLabel="Resolviendo invitación" color={colors.primary} />}
      <View className="mt-3 flex-row items-center justify-between gap-3">
        <Pressable accessibilityRole="button" disabled={pagina <= 1 || query.isFetching || state.pendiente} onPress={() => setPagina(pagina - 1)} className="min-h-[48px] justify-center"><Text className="text-primary">Anterior</Text></Pressable>
        <Text className="text-text">Página {pagina}{query.data && !query.isError ? ` · ${query.data.meta.total} pendientes` : ''}</Text>
        <Pressable accessibilityRole="button" disabled={!query.data || query.isError || pagina >= query.data.meta.totalPaginas || query.isFetching || state.pendiente} onPress={() => setPagina(pagina + 1)} className="min-h-[48px] justify-center"><Text className="text-primary">Siguiente</Text></Pressable>
      </View>
    </ScrollView>
  </View>;
}
