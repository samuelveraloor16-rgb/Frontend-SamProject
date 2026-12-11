import { useInfiniteQuery } from '@tanstack/react-query';
import { useLayoutEffect, useRef } from 'react';
import { ActivityIndicator, Alert, Pressable, Text, View } from 'react-native';
import { listarMiembrosEspacio } from '../api/espacios';
import { getTokenVersion } from '../api/tokenStorage';
import type { Proyecto } from '../api/types';
import { mensajeDeError } from '../api/client';
import { useGuardaContexto } from '../lib/useGuardaContexto';

type Persona = Proyecto['miembros'][number];
type Props = { espacioId: string; valor: Persona[]; onChange: (personas: Persona[]) => void; disabled: boolean; confirmarQuitar?: boolean };

/** Consulta paginada del espacio en lectura. Solo cambia un borrador de ProyectoMiembro. */
export function SelectorMiembrosProyecto({ espacioId, valor, onChange, disabled, confirmarQuitar = false }: Props) {
  const version = getTokenVersion();
  const contexto = useGuardaContexto(`${espacioId}:${version}:${disabled}`);
  const seleccionActual = useRef(valor);
  useLayoutEffect(() => { seleccionActual.current = valor; }, [valor]);
  const query = useInfiniteQuery({
    queryKey: ['miembros-espacio', espacioId, 'seleccion-proyecto', version],
    enabled: !disabled && !!espacioId,
    initialPageParam: 1,
    queryFn: ({ pageParam, signal }) => listarMiembrosEspacio(espacioId, pageParam, signal),
    getNextPageParam: p => p.meta.pagina < p.meta.totalPaginas ? p.meta.pagina + 1 : undefined,
    retry: false,
    refetchOnMount: 'always',
  });
  const personas = query.isError ? [] : [...new Map((query.data?.pages.flatMap(p => p.datos) ?? []).map(m => [m.usuarioId, m])).values()];
  const cambiar = (persona: Persona, quitar: boolean) => {
    if (disabled || query.isError || !query.isSuccess || version !== getTokenVersion()) return;
    const vigente = contexto.capturar();
    const aplicar = () => { if (vigente() && version === getTokenVersion() && seleccionActual.current === valor) onChange(quitar ? valor.filter(m => m.id !== persona.id) : [...valor, persona]); };
    if (quitar && confirmarQuitar) Alert.alert('¿Quitar del proyecto?', `${persona.nombre} se quitará de este proyecto al guardar. No se quitará del espacio ni se cambiarán sus roles o tareas.`, [
      { text: 'Cancelar', style: 'cancel' }, { text: 'Quitar del proyecto', onPress: aplicar },
    ]);
    else aplicar();
  };
  return <View className="mb-4">
    <Text className="mb-1.5 text-[13px] font-semibold text-text">Miembros del proyecto</Text>
    <Text className="mb-2 text-[13px] text-text">Selecciona personas del espacio. Los cambios se aplican al guardar el proyecto.</Text>
    {!query.isError ? valor.map(m => <Pressable key={m.id} accessibilityRole="button" accessibilityLabel={`Quitar del proyecto a ${m.nombre}`} disabled={disabled || !query.isSuccess} onPress={() => cambiar(m, true)} className="min-h-[48px] justify-center border-b border-secondary py-2"><Text className="text-text">{m.nombre} · Quitar del proyecto</Text></Pressable>) : null}
    {query.isPending || query.isFetching ? <ActivityIndicator color="#245B4A" /> : null}
    {query.isError ? <View><Text accessibilityLiveRegion="polite" className="text-[#8C2F28]">No pudimos cargar los miembros. {mensajeDeError(query.error)}</Text><Pressable accessibilityRole="button" onPress={() => void query.refetch()} className="min-h-[48px] justify-center"><Text className="font-semibold text-primary">Reintentar miembros</Text></Pressable></View> : null}
    {personas.map(m => {
      const seleccionado = valor.some(v => v.id === m.usuarioId);
      return <Pressable key={m.usuarioId} accessibilityRole="checkbox" accessibilityLabel={m.nombre} accessibilityState={{ checked: seleccionado, disabled }} disabled={disabled} onPress={() => cambiar({ id: m.usuarioId, nombre: m.nombre, email: m.email }, seleccionado)} className="min-h-[56px] justify-center border-b border-secondary py-2">
        <Text className="text-text">{m.nombre}{seleccionado ? ' ✓' : ''}</Text><Text className="text-[12px] text-text opacity-60">{m.email}</Text>
      </Pressable>;
    })}
    {query.isSuccess && !personas.length ? <Text className="text-text">No hay miembros disponibles.</Text> : null}
    {!query.isError && query.hasNextPage ? <Pressable accessibilityRole="button" disabled={disabled || query.isFetching} onPress={() => { if (!disabled && !query.isFetching) void query.fetchNextPage(); }} className="min-h-[48px] justify-center"><Text className="font-semibold text-primary">Cargar más miembros</Text></Pressable> : null}
  </View>;
}
