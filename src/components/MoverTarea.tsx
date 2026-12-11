import { useLayoutEffect, useRef, useState } from 'react';
import { Alert, Pressable, Text, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useInfiniteQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { listarProyectos } from '../api/proyectos';
import { moverTarea } from '../api/tareas';
import { mensajeDeError } from '../api/client';
import type { RootStackParamList } from '../navigation/types';
import { accesoDenegado, resultadoIncierto } from '../lib/accionesProyecto';
import { useGuardaContexto } from '../lib/useGuardaContexto';

type Operacion = { tareaId: string; origen: string; destino: string; espacioId: string; vigente: () => boolean };

export function MoverTarea({ tareaId, proyectoId, espacioId, bloqueado }: { tareaId: string; proyectoId: string; espacioId: string; bloqueado: boolean }) {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const queryClient = useQueryClient();
  const contexto = useGuardaContexto(`${tareaId}:${proyectoId}`);
  const [visible, setVisible] = useState(false);
  const [mensaje, setMensaje] = useState<string | null>(null);
  const [bloqueo, setBloqueo] = useState(false);
  const ocupado = useRef(false);
  const query = useInfiniteQuery({
    queryKey: ['proyectos', espacioId, 'destinos-tarea'], enabled: visible,
    initialPageParam: 1,
    queryFn: ({ pageParam }) => listarProyectos(espacioId, { page: pageParam, pageSize: 50 }),
    getNextPageParam: last => last.meta.pagina < last.meta.totalPaginas ? last.meta.pagina + 1 : undefined,
  });
  const destinos = query.isError ? [] : query.data?.pages.flatMap(p => p.datos).filter(p => p.id !== proyectoId && p.espacioId === espacioId && !p.archivado && !p.esBandejaDeEntrada) ?? [];
  const estadoActual = useRef({ bloqueado, bloqueo, destinos: new Set<string>() });
  useLayoutEffect(() => { estadoActual.current = { bloqueado, bloqueo, destinos: new Set(destinos.map(p => p.id)) }; });
  const invalidar = async (op: Operacion) => {
    await Promise.all([['tarea'], ['tareas'], ['proyecto', op.origen], ['proyecto', op.destino], ['progreso', op.origen], ['progreso', op.destino], ['proyectos'], ['bandeja-total'], ['calendario', op.espacioId]].map(queryKey => queryClient.invalidateQueries({ queryKey })));
  };
  const mover = useMutation({
    mutationFn: (op: Operacion) => moverTarea(op.tareaId, op.destino),
    onSuccess: async (respuesta, op) => {
      await invalidar(op);
      if (!op.vigente()) return;
      if (respuesta.proyectoId !== op.destino) { setBloqueo(true); setMensaje('No se pudo confirmar el destino. Actualiza la tarea antes de continuar.'); return; }
      navigation.replace('Proyecto', { proyectoId: op.destino });
    },
    onError: (error, op) => {
      void invalidar(op);
      if (!op.vigente()) return;
      if (resultadoIncierto(error)) { setBloqueo(true); setMensaje('No se pudo confirmar el traslado. Actualiza la tarea y revisa su proyecto antes de intentarlo otra vez.'); }
      else if (accesoDenegado(error)) { setBloqueo(true); setMensaje('La tarea o el proyecto ya no están disponibles. Actualiza la pantalla.'); }
      else setMensaje(mensajeDeError(error));
    },
    onSettled: () => { ocupado.current = false; },
  });
  const confirmar = (destino: string, nombre: string) => {
    if (bloqueado || bloqueo || ocupado.current || query.isError || !destinos.some(p => p.id === destino)) return;
    const op: Operacion = { tareaId, origen: proyectoId, destino, espacioId, vigente: contexto.capturar() };
    Alert.alert('¿Mover tarea?', `La tarea y sus subtareas se moverán a «${nombre}».`, [
      { text: 'Cancelar', style: 'cancel' },
      { text: 'Mover tarea', onPress: () => {
        if (!op.vigente() || ocupado.current || estadoActual.current.bloqueo || estadoActual.current.bloqueado || !estadoActual.current.destinos.has(destino)) return;
        ocupado.current = true; setMensaje(null); mover.mutate(op);
      } },
    ]);
  };
  return <View className="mt-5 rounded-xl border border-secondary bg-white px-4 py-3">
    <Pressable accessibilityRole="button" accessibilityState={{ expanded: visible, disabled: bloqueado || bloqueo || mover.isPending }} disabled={bloqueado || bloqueo || mover.isPending} onPress={() => setVisible(v => !v)} className="min-h-[48px] justify-center"><Text className="font-semibold text-primary">{visible ? 'Cerrar destinos' : 'Mover a otro proyecto'}</Text></Pressable>
    {bloqueado ? <Text className="text-text">Guarda o descarta los cambios de la tarea antes de moverla.</Text> : null}
    {visible ? <View>
      {query.isLoading ? <Text className="text-text">Cargando proyectos…</Text> : null}
      {query.isError ? <Pressable accessibilityRole="button" onPress={() => void query.refetch()}><Text accessibilityLiveRegion="polite" className="text-[#8C2F28]">No pudimos cargar los proyectos. {mensajeDeError(query.error)} Toca para reintentar.</Text></Pressable> : null}
      {destinos.map(p => <Pressable key={p.id} accessibilityRole="button" accessibilityLabel={`Mover a ${p.nombre}`} disabled={bloqueado || bloqueo || mover.isPending} onPress={() => confirmar(p.id, p.nombre)} className="min-h-[48px] justify-center border-b border-secondary"><Text className="text-text">{p.nombre}</Text></Pressable>)}
      {!query.isLoading && !query.isError && !destinos.length && !query.hasNextPage ? <Text className="text-text">No hay otros proyectos activos disponibles.</Text> : null}
      {query.hasNextPage ? <Pressable accessibilityRole="button" disabled={query.isFetchingNextPage} onPress={() => void query.fetchNextPage()} className="min-h-[48px] justify-center"><Text className="font-semibold text-primary">{query.isFetchingNextPage ? 'Cargando…' : 'Cargar más proyectos'}</Text></Pressable> : null}
    </View> : null}
    {mensaje ? <Text accessibilityLiveRegion="polite" className="mt-2 text-[#8C2F28]">{mensaje}</Text> : null}
  </View>;
}
