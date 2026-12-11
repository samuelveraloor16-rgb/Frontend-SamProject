import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { useInfiniteQuery } from '@tanstack/react-query';
import { listarProyectos } from '../api/proyectos';
import { mensajeDeError } from '../api/client';

export function ProyectosArchivados({ espacioId, onAbrir }: { espacioId: string; onAbrir: (id: string) => void }) {
  const [visible, setVisible] = useState(false);
  const query = useInfiniteQuery({
    queryKey: ['proyectos', espacioId, 'incluye-archivados'],
    enabled: visible,
    initialPageParam: 1,
    queryFn: ({ pageParam }) => listarProyectos(espacioId, { archivados: true, page: pageParam, pageSize: 50 }),
    getNextPageParam: last => last.meta.pagina < last.meta.totalPaginas ? last.meta.pagina + 1 : undefined,
  });
  const archivados = query.isError ? [] : query.data?.pages.flatMap(p => p.datos).filter(p => p.archivado) ?? [];
  return <View className="mb-4">
    <Pressable accessibilityRole="button" accessibilityState={{ expanded: visible }} onPress={() => setVisible(v => !v)} className="min-h-[48px] justify-center"><Text className="font-semibold text-primary">{visible ? 'Ocultar proyectos archivados' : 'Ver proyectos archivados'}</Text></Pressable>
    {visible ? <View>
      {query.isLoading ? <Text className="text-text">Cargando proyectos…</Text> : null}
      {query.isError ? <Pressable accessibilityRole="button" onPress={() => void query.refetch()}><Text accessibilityLiveRegion="polite" className="text-[#8C2F28]">No pudimos cargar los proyectos. {mensajeDeError(query.error)} Toca para reintentar.</Text></Pressable> : null}
      {archivados.map(p => <Pressable key={p.id} accessibilityRole="button" accessibilityLabel={`Abrir proyecto archivado ${p.nombre}`} onPress={() => onAbrir(p.id)} className="min-h-[48px] justify-center border-b border-secondary"><Text className="text-text">{p.nombre}</Text></Pressable>)}
      {!query.isLoading && !query.isError && archivados.length === 0 && !query.hasNextPage ? <Text className="text-text">No hay proyectos archivados.</Text> : null}
      {query.hasNextPage ? <Pressable accessibilityRole="button" disabled={query.isFetchingNextPage} onPress={() => void query.fetchNextPage()} className="min-h-[48px] justify-center"><Text className="font-semibold text-primary">{query.isFetchingNextPage ? 'Cargando…' : 'Buscar más proyectos'}</Text></Pressable> : null}
    </View> : null}
  </View>;
}
