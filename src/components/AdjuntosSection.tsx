import { useEffect, useState } from 'react';
import { Text, View } from 'react-native';
import { useIsFocused } from '@react-navigation/native';
import { useInfiniteQuery, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '../auth/AuthContext';
import { adjuntosDenegados, adjuntosKey, adjuntosLecturaOptions, mensajeAdjuntos } from '../lib/adjuntosLectura';
import { PrimaryButton } from './PrimaryButton';

/** Consulta explícita: no anuncia carga/descarga/borrado todavía no operativos. */
export function AdjuntosSection({ tareaId }: { tareaId: string }) {
  const auth = useAuth(), sello = auth.capturarSesion(), focused = useIsFocused();
  const [abierto, setAbierto] = useState(false);
  const sesion = sello ? `${sello.usuarioId}:${sello.generation}:${sello.tokenVersion}` : '';
  return <View className="my-4">
    <Text className="mb-3 text-[16px] font-semibold text-primary">Adjuntos</Text>
    {!abierto ? <PrimaryButton titulo="Consultar adjuntos" onPress={() => setAbierto(true)} />
      : focused && sello ? <AdjuntosLectura key={`${tareaId}:${sesion}`} tareaId={tareaId} sesion={sesion} vigente={() => auth.esSesionActual(sello)} /> : null}
  </View>;
}
export function AdjuntosLectura({ tareaId, sesion, vigente }: { tareaId: string; sesion: string; vigente: () => boolean }) {
  const client = useQueryClient(), [denegado, setDenegado] = useState(false);
  const query = useInfiniteQuery({ ...adjuntosLecturaOptions(tareaId, sesion, vigente, () => setDenegado(true)), enabled: !denegado });
  const sinAcceso = denegado || adjuntosDenegados(query.error);
  useEffect(() => { if (sinAcceso) client.removeQueries({ queryKey: adjuntosKey(tareaId, sesion), exact: true }); }, [client, sinAcceso, tareaId, sesion]);
  const cargando = query.isFetching;
  const mostrar = !sinAcceso && !query.isError && !query.isPending && (!cargando || query.isFetchingNextPage);
  const rows = mostrar ? query.data?.pages.flatMap(p => p.datos) ?? [] : [];
  return <View>
    <Text className="mb-3 text-[14px] leading-5 text-text">Consulta de archivos de esta tarea. La carga, apertura y eliminación aún no están disponibles.</Text>
    {rows.map(a => <View key={a.id} className="border-b border-secondary py-3">
      <Text className="text-[14px] font-semibold leading-5 text-text">{a.nombreArchivo}</Text>
      <Text className="text-[14px] leading-5 text-text">{a.tamanoBytes} bytes · {a.estado === 'ANALIZANDO' ? 'En análisis' : 'Análisis completado'}</Text>
    </View>)}
    {sinAcceso || query.isError ? <Text accessibilityLiveRegion="polite" className="mb-3 text-[14px] leading-5 text-text">{mensajeAdjuntos(query.error)}</Text>
      : query.isPending || cargando ? <Text accessibilityLiveRegion="polite" className="mb-3 text-[14px] text-text">Consultando adjuntos…</Text>
        : rows.length === 0 ? <Text className="mb-3 text-[14px] text-text">No hay adjuntos visibles en esta tarea.</Text> : null}
    {!sinAcceso ? <PrimaryButton titulo={query.isError ? 'Reintentar consulta' : 'Actualizar adjuntos'} cargando={cargando}
      onPress={() => { if (!cargando) void client.resetQueries({ queryKey: adjuntosKey(tareaId, sesion), exact: true }); }} /> : null}
    {!sinAcceso && !query.isError && query.hasNextPage ? <PrimaryButton titulo="Consultar más adjuntos" deshabilitado={cargando}
      onPress={() => { if (!cargando) void query.fetchNextPage({ cancelRefetch: false }); }} /> : null}
  </View>;
}
