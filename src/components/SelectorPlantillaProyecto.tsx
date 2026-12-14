import { useQuery } from '@tanstack/react-query';
import { ActivityIndicator, Pressable, Text, View } from 'react-native';
import { obtenerPlantillas } from '../api/proyectos';
import { ApiRequestError, mensajeDeError } from '../api/client';
import { getTokenVersion } from '../api/tokenStorage';
import { colors } from '../theme/colors';

export type PlantillaElegida = { id: string; version: string } | null;

export function SelectorPlantillaProyecto({ espacioId, generacion, valor, onChange, disabled }: {
  espacioId: string; generacion: number; valor: PlantillaElegida;
  onChange: (valor: PlantillaElegida) => void; disabled: boolean;
}) {
  const tokenVersion = getTokenVersion();
  const query = useQuery({
    queryKey: ['plantillas-proyectos', tokenVersion, espacioId, generacion],
    queryFn: ({ signal }) => obtenerPlantillas(signal),
    retry: false, refetchOnMount: 'always', refetchOnWindowFocus: false,
  });
  const catalogo = query.isSuccess && !query.isFetching ? query.data : undefined;
  const seleccion = catalogo && valor && catalogo.version === valor.version ? catalogo.plantillas.find(p => p.id === valor.id) : undefined;
  const elegir = (v: PlantillaElegida) => { if (!disabled && tokenVersion === getTokenVersion()) onChange(v); };
  return <View className="mb-4">
    <Text className="mb-2 text-[15px] font-semibold text-text">Cómo empezar</Text>
    <Pressable accessibilityRole="radio" accessibilityState={{ checked: valor === null, disabled }}
      accessibilityLabel="Comenzar desde cero" disabled={disabled} onPress={() => elegir(null)}
      className="min-h-[48px] justify-center rounded-xl border border-secondary bg-white px-4 py-3">
      <Text className="text-text">{valor === null ? '● ' : '○ '}Comenzar desde cero</Text>
    </Pressable>
    {query.isFetching ? <View className="py-3"><ActivityIndicator color={colors.primary} /><Text className="text-text">Cargando plantillas…</Text></View> : null}
    {query.isError ? <Text accessibilityLiveRegion="polite" className="mt-2 text-text">{query.error instanceof ApiRequestError && query.error.statusCode === 404 ? 'Las plantillas aún no están disponibles. Puedes comenzar desde cero.' : `No se pudieron cargar las plantillas. ${mensajeDeError(query.error)}`}</Text> : null}
    {catalogo?.plantillas.map(p => <Pressable key={p.id} accessibilityRole="radio"
      accessibilityLabel={p.nombre} accessibilityState={{ checked: seleccion?.id === p.id, disabled }}
      disabled={disabled} onPress={() => elegir({ id: p.id, version: catalogo.version })}
      className="mt-2 min-h-[48px] justify-center rounded-xl border border-secondary bg-white px-4 py-3">
      <Text className="text-text">{seleccion?.id === p.id ? '● ' : '○ '}{p.nombre}</Text>
    </Pressable>)}
    {seleccion ? <View className="mt-3 rounded-xl bg-secondary px-4 py-3">
      <Text accessibilityRole="header" className="font-semibold text-primary">Tareas incluidas en {seleccion.nombre}</Text>
      {seleccion.tareas.map((t, i) => <Text key={i} className="mt-1 text-text">• {t}</Text>)}
      <Text className="mt-2 text-text">Las tareas se crean sin responsable ni fecha límite.</Text>
    </View> : null}
  </View>;
}
