import { useLayoutEffect, useRef, useState } from 'react';
import { ActivityIndicator, Modal, Pressable, ScrollView, Text, View } from 'react-native';
import { useInfiniteQuery } from '@tanstack/react-query';
import { listarMiembrosEspacio } from '../api/espacios';
import { getTokenVersion } from '../api/tokenStorage';
import { mensajeDeError } from '../api/client';
import type { Tarea } from '../api/types';
import { useGuardaContexto } from '../lib/useGuardaContexto';

type Persona = NonNullable<Tarea['responsable']>;
type Props = { espacioId: string; proyectoId: string; valor: Persona | null; disabled: boolean;
  onSeleccionar: (persona: Persona | null) => void; filtro?: boolean };

/** Directorio solo lector del ESPACIO, no de ProyectoMiembro. No modifica roles. */
export function SelectorResponsableTarea({ espacioId, proyectoId, valor, disabled, onSeleccionar, filtro = false }: Props) {
  const [abierto, setAbierto] = useState(false);
  const version = getTokenVersion();
  const clave = `${version}:${espacioId}:${proyectoId}`;
  const contexto = useGuardaContexto(clave);
  const actual = useRef({ clave, disabled });
  useLayoutEffect(() => { actual.current = { clave, disabled }; }, [clave, disabled]);
  const query = useInfiniteQuery({
    queryKey: ['miembros-espacio', espacioId, 'responsable-tarea', proyectoId, version],
    enabled: abierto && !disabled && !!espacioId,
    initialPageParam: 1,
    queryFn: ({ pageParam, signal }) => listarMiembrosEspacio(espacioId, pageParam, signal),
    getNextPageParam: last => last.meta.pagina < last.meta.totalPaginas ? last.meta.pagina + 1 : undefined,
  });
  // No sustituir el nombre actual por un ID ni por «sin asignar» al cambiar página.
  const personas = query.isError ? [] : [...new Map((query.data?.pages.flatMap(p => p.datos) ?? []).map(m => [m.usuarioId, m])).values()];
  const elegir = (persona: Persona | null) => {
    if (actual.current.disabled || actual.current.clave !== clave || version !== getTokenVersion() || !contexto.capturar()()) return;
    if (persona && (!query.isSuccess || query.isError)) return;
    onSeleccionar(persona); setAbierto(false);
  };
  const sinSeleccion = filtro ? 'Todos' : 'Sin responsable';
  const texto = valor?.nombre ?? (filtro ? 'Responsable' : sinSeleccion);
  return <View className={filtro ? '' : 'mb-4'}>
    {!filtro ? <Text className="mb-1.5 text-[13px] font-semibold text-text">Responsable</Text> : null}
    <Pressable accessibilityRole="button" accessibilityLabel={`Responsable: ${valor?.nombre ?? sinSeleccion}`}
      disabled={disabled} accessibilityState={{ disabled, expanded: abierto }} onPress={() => { if (!actual.current.disabled) setAbierto(true); }}
      className={filtro ? `min-h-[48px] justify-center rounded-full border px-4 ${valor ? 'border-primary bg-secondary' : 'border-secondary bg-white'}` : 'min-h-[52px] justify-center rounded-xl border border-secondary bg-white px-4 py-3'}>
      <Text className="text-[15px] text-text">{texto}</Text>
      {!filtro && valor?.email ? <Text className="text-[12px] text-text opacity-60">{valor.email}</Text> : null}
    </Pressable>
    <Modal visible={abierto && !disabled} transparent animationType="slide" onRequestClose={() => setAbierto(false)}>
      <View className="flex-1 justify-end bg-black/30">
        <View accessibilityViewIsModal className="max-h-[80%] rounded-t-3xl bg-background px-5 pb-8 pt-5">
          <Text accessibilityRole="header" className="mb-2 text-[19px] font-semibold text-primary">Responsable del espacio</Text>
          <ScrollView keyboardShouldPersistTaps="handled">
            <Pressable accessibilityRole="button" accessibilityLabel={sinSeleccion} onPress={() => elegir(null)} className="min-h-[52px] justify-center border-b border-secondary">
              <Text className="font-semibold text-primary">{sinSeleccion}{!valor ? ' ✓' : ''}</Text>
            </Pressable>
            {valor ? <Text className="my-3 text-[14px] text-text">Actual: {valor.nombre}</Text> : null}
            {query.isLoading || query.isPending ? <ActivityIndicator color="#245B4A" /> : null}
            {query.isError ? <View><Text accessibilityLiveRegion="polite" className="mt-3 text-[#8C2F28]">No pudimos cargar los miembros. {mensajeDeError(query.error)}</Text><Pressable accessibilityRole="button" onPress={() => void query.refetch()} className="min-h-[48px] justify-center"><Text className="font-semibold text-primary">Reintentar miembros</Text></Pressable></View> : null}
            {personas.map(m => <Pressable key={m.usuarioId} accessibilityRole="button" accessibilityLabel={`Asignar a ${m.nombre}`}
              accessibilityState={{ selected: valor?.id === m.usuarioId }}
              onPress={() => elegir({ id: m.usuarioId, nombre: m.nombre, email: m.email })} className="min-h-[56px] justify-center border-b border-secondary py-3">
              <Text className="text-[15px] text-text">{m.nombre}{valor?.id === m.usuarioId ? ' ✓' : ''}</Text><Text className="text-[12px] text-text opacity-60">{m.email}</Text>
            </Pressable>)}
            {query.isSuccess && !query.isError && personas.length === 0 ? <Text className="my-3 text-text">No hay miembros en esta página.</Text> : null}
            {!query.isError && query.hasNextPage ? <Pressable accessibilityRole="button" disabled={query.isFetching} onPress={() => { if (!query.isFetching) void query.fetchNextPage(); }} className="min-h-[48px] justify-center"><Text className="font-semibold text-primary">{query.isFetchingNextPage ? 'Cargando…' : 'Cargar más miembros'}</Text></Pressable> : null}
          </ScrollView>
          <Pressable accessibilityRole="button" onPress={() => setAbierto(false)} className="min-h-[48px] items-center justify-center"><Text className="font-semibold text-primary">Cerrar responsables</Text></Pressable>
        </View>
      </View>
    </Modal>
  </View>;
}
