import { Pressable, Text, View } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { RootStackParamList } from '../navigation/types';
import { obtenerTarea } from '../api/tareas';
import { ApiRequestError } from '../api/client';
import { avisoProximaTarea } from '../lib/recurrenciaTarea';
import { getTokenVersion } from '../api/tokenStorage';

/** Sólo lectura del enlace persistido; no busca ni calcula la próxima ocurrencia. */
export function ProximaTarea({ tareaId }: { tareaId: string }) {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const version = getTokenVersion();
  const query = useQuery({ queryKey: ['tarea', tareaId], queryFn: () => obtenerTarea(tareaId), retry: false });
  const disponible = query.isSuccess && !query.isError && query.data?.id === tareaId;
  return <View className="mb-4 rounded-xl border border-secondary px-4 py-3">
    <Text className="text-[13px] leading-5 text-text">{avisoProximaTarea}</Text>
    <Text className="mt-2 text-[13px] leading-5 text-text">Editar esta ocurrencia no cambia tareas ya creadas.</Text>
    {query.isPending ? <Text className="mt-2 text-[13px] text-text">Consultando siguiente tarea…</Text> : null}
    {query.isError ? <Text accessibilityLiveRegion="polite" className="mt-2 text-[13px] text-text">{
      query.error instanceof ApiRequestError && query.error.statusCode === 404
        ? 'La siguiente tarea ya no está disponible o no tienes acceso. No se ha detenido su repetición.'
        : 'No pudimos consultar la siguiente tarea. No se ha detenido su repetición.'
    }</Text> : null}
    {disponible ? <>
      {query.data.estado === 'HECHA' ? <Text className="mt-2 text-[13px] text-text">La siguiente también está hecha. Ábrela y sigue su enlace hasta la pendiente.</Text> : null}
      <Pressable accessibilityRole="button" accessibilityLabel={`Abrir siguiente tarea: ${query.data.titulo}`}
        onPress={() => { if (version === getTokenVersion()) navigation.push('TareaDetalle', { tareaId }); }}
        className="mt-2 min-h-[48px] justify-center rounded-xl border border-primary px-4 py-3">
        <Text className="text-[14px] font-semibold text-primary">Siguiente: {query.data.titulo}</Text>
      </Pressable>
    </> : null}
    {query.isError ? <Pressable accessibilityRole="button" accessibilityLabel="Consultar siguiente tarea otra vez"
      onPress={() => { if (version === getTokenVersion()) void query.refetch(); }} className="mt-2 min-h-[48px] justify-center">
      <Text className="text-[14px] text-primary">Volver a consultar</Text>
    </Pressable> : null}
  </View>;
}
