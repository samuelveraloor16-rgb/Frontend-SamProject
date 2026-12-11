import { useRef, useState } from 'react';
import { ActivityIndicator, Pressable, Text, TextInput, View } from 'react-native';
import { useInfiniteQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { crearEtiquetaEspacio, listarEtiquetasEspacio } from '../api/etiquetas';
import { mensajeDeError } from '../api/client';
import type { Etiqueta } from '../api/types';
import { accesoDenegado, resultadoIncierto } from '../lib/accionesProyecto';
import { useGuardaContexto } from '../lib/useGuardaContexto';
import { getTokenVersion } from '../api/tokenStorage';

type Envio = { espacioId: string; nombre: string; vigente: () => boolean; terminar: () => void };
type Props = { espacioId: string; proyectoId: string; seleccionadas: string[]; disabled: boolean;
  actuales?: Etiqueta[];
  onSeleccionar: (ids: string[]) => void; onInicio: () => (() => void) | null; onAccesoPerdido: () => void };

/** Selección del conjunto completo, también cuando una etiqueta actual está fuera de página. */
export function SelectorEtiquetasTarea({ espacioId, proyectoId, seleccionadas, actuales = [], disabled, onSeleccionar, onInicio, onAccesoPerdido }: Props) {
  const queryClient = useQueryClient();
  const contexto = useGuardaContexto(`${proyectoId}:${espacioId}`);
  const [nombre, setNombre] = useState('');
  const [abierto, setAbierto] = useState(false);
  const [creadas, setCreadas] = useState<Etiqueta[]>([]);
  const [mensaje, setMensaje] = useState<string | null>(null);
  const [incierto, setIncierto] = useState(false);
  const ocupado = useRef(false);
  const query = useInfiniteQuery({
    queryKey: ['etiquetas', espacioId, 'selector-tarea'], initialPageParam: 1,
    queryFn: ({ pageParam }) => listarEtiquetasEspacio(espacioId, pageParam),
    getNextPageParam: last => last.meta.pagina < last.meta.totalPaginas ? last.meta.pagina + 1 : undefined,
  });
  const crear = useMutation({
    mutationFn: async (op: Envio) => {
      const e = await crearEtiquetaEspacio(op.espacioId, op.nombre, '#D5C78E');
      if (!e || typeof e.id !== 'string' || !e.id || typeof e.nombre !== 'string' || !e.nombre) throw new Error('Respuesta inesperada');
      return e;
    },
    onSuccess: (etiqueta, op) => {
      void queryClient.invalidateQueries({ queryKey: ['etiquetas', op.espacioId] });
      if (!op.vigente()) return;
      setCreadas(prev => [...prev.filter(e => e.id !== etiqueta.id), etiqueta]);
      onSeleccionar([...new Set([...seleccionadas, etiqueta.id])]);
      setNombre(''); setAbierto(false); setMensaje('Etiqueta creada y seleccionada para esta tarea.');
    },
    onError: (error, op) => {
      void queryClient.invalidateQueries({ queryKey: ['etiquetas', op.espacioId] });
      if (!op.vigente()) return;
      if (accesoDenegado(error)) { onAccesoPerdido(); return; }
      if (resultadoIncierto(error)) { setIncierto(true); setMensaje('No se pudo confirmar si se creó. Actualiza la lista y comprueba el nombre. Para volver a crear, abre de nuevo el formulario de tarea.'); return; }
      const status = (error as { statusCode?: number })?.statusCode;
      setMensaje(status === 409 ? 'Ya existe una etiqueta con ese nombre. Selecciónala en la lista.' : mensajeDeError(error));
    },
    onSettled: (_data, _error, op) => { ocupado.current = false; op.terminar(); },
  });
  const limite = seleccionadas.length >= 20;
  const puedeCrear = !disabled && !limite && !incierto && query.isSuccess && !query.isError && !crear.isPending && nombre.trim().length > 0 && nombre.trim().length <= 60;
  const enviar = () => {
    if (!puedeCrear || ocupado.current) return;
    const captura = contexto.capturar();
    const version = getTokenVersion();
    const vigente = () => version === getTokenVersion() && captura();
    if (!vigente()) return;
    const terminar = onInicio();
    if (!terminar) return;
    ocupado.current = true; setMensaje(null);
    crear.mutate({ espacioId, nombre: nombre.trim(), vigente, terminar });
  };
  const disponibles = [...new Map([...actuales, ...(query.isError ? [] : query.data?.pages.flatMap(p => p.datos) ?? []), ...creadas].map(e => [e.id, e])).values()];
  return <View className="mb-4">
    <Text className="mb-1.5 text-[13px] font-semibold text-text">Etiquetas (opcional)</Text>
    {query.isLoading ? <ActivityIndicator color="#245B4A" /> : query.isError ? <Pressable accessibilityRole="button" onPress={() => void query.refetch()} className="min-h-[48px] justify-center"><Text accessibilityLiveRegion="polite" className="text-[#8C2F28]">No pudimos cargar las etiquetas. {mensajeDeError(query.error)} Toca para reintentar.</Text></Pressable> : null}
      {disponibles.length === 0 && query.isSuccess && !query.isError && !query.hasNextPage ? <Text className="text-text">Este espacio aún no tiene etiquetas.</Text> : null}
      <View className="flex-row flex-wrap gap-2">{disponibles.map(e => <Pressable key={e.id} accessibilityRole="button" accessibilityLabel={`Etiqueta ${e.nombre}`} accessibilityState={{ selected: seleccionadas.includes(e.id), disabled: disabled || (limite && !seleccionadas.includes(e.id)) }} disabled={disabled || (limite && !seleccionadas.includes(e.id))} onPress={() => { if (disabled || ocupado.current || (limite && !seleccionadas.includes(e.id))) return; onSeleccionar(seleccionadas.includes(e.id) ? seleccionadas.filter(id => id !== e.id) : [...seleccionadas, e.id]); }} className={`min-h-[48px] justify-center rounded-full border px-4 ${seleccionadas.includes(e.id) ? 'border-primary bg-primary' : 'border-secondary bg-white'}`}><Text className={seleccionadas.includes(e.id) ? 'font-semibold text-[#F7F8F5]' : 'font-semibold text-text'}>{e.nombre}{seleccionadas.includes(e.id) ? ' ✓' : ''}</Text></Pressable>)}</View>
      {limite ? <Text className="mt-2 text-text">Puedes seleccionar hasta 20 etiquetas. Quita una para añadir otra.</Text> : null}
      {query.hasNextPage ? <Pressable accessibilityRole="button" disabled={query.isFetchingNextPage} onPress={() => void query.fetchNextPage()} className="min-h-[48px] justify-center"><Text className="font-semibold text-primary">{query.isFetchingNextPage ? 'Cargando…' : 'Cargar más etiquetas'}</Text></Pressable> : null}
      {!abierto ? <Pressable accessibilityRole="button" disabled={disabled || incierto || limite || !query.isSuccess || query.isError} onPress={() => { setAbierto(true); setMensaje(null); }} className="min-h-[48px] justify-center"><Text className="font-semibold text-primary">Crear etiqueta</Text></Pressable> : <View>
        <TextInput accessibilityLabel="Nombre de la etiqueta" value={nombre} onChangeText={setNombre} editable={!disabled && !crear.isPending && !incierto} maxLength={60} placeholder="Nombre de la etiqueta" placeholderTextColor="#8A968E" className="min-h-[48px] rounded-xl border border-secondary bg-white px-4 text-text" />
        <Pressable accessibilityRole="button" accessibilityState={{ disabled: !puedeCrear, busy: crear.isPending }} disabled={!puedeCrear} onPress={enviar} className="min-h-[48px] justify-center"><Text className="font-semibold text-primary">{crear.isPending ? 'Creando etiqueta…' : 'Guardar etiqueta'}</Text></Pressable>
        <Pressable accessibilityRole="button" disabled={crear.isPending} onPress={() => setAbierto(false)} className="min-h-[48px] justify-center"><Text className="text-text">Cancelar</Text></Pressable>
      </View>}
    {mensaje ? <Text accessibilityLiveRegion="polite" className="mt-2 text-text">{mensaje}</Text> : null}
    {incierto ? <Pressable accessibilityRole="button" onPress={() => void query.refetch()} className="min-h-[48px] justify-center"><Text className="font-semibold text-primary">Actualizar etiquetas</Text></Pressable> : null}
  </View>;
}
