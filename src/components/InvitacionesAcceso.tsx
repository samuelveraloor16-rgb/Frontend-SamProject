import { Pressable, Text } from 'react-native';
import { useEffect } from 'react';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { RootStackParamList } from '../navigation/types';
import { useListaInvitaciones } from '../hooks/useInvitaciones';

export function InvitacionesAcceso({ revision = 0 }: { revision?: number }) {
  const nav = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const query = useListaInvitaciones('recibidas', 1, 1);
  const { refetch, vigente } = query;
  useEffect(() => { if (revision > 0 && vigente()) void refetch(); }, [revision, refetch, vigente]);
  return <Pressable accessibilityRole="button" accessibilityLabel="Abrir invitaciones"
    onPress={() => nav.navigate('Invitaciones')}
    className="mt-4 min-h-[56px] rounded-2xl border border-secondary bg-white px-4 py-3">
    <Text className="text-[16px] font-semibold text-primary">Invitaciones</Text>
    <Text accessibilityLiveRegion="polite" className="mt-1 text-[13px] text-text">
      {query.isError ? 'No se pudo actualizar el total. Abre para reintentar.'
        : query.data ? `Recibidas pendientes: ${query.data.meta.total}` : 'Consultando invitaciones…'}
    </Text>
  </Pressable>;
}
