import { useInfiniteQuery } from '@tanstack/react-query';
import { listarEspacios } from '../api/espacios';
import { siguientePaginaEspacios, unirEspacios } from '../lib/espacios';

/** Solo avanza por acción del usuario; refetch recarga las páginas ya solicitadas. */
export function useEspacios() {
  const query = useInfiniteQuery({
    queryKey: ['espacios', 'lista'],
    initialPageParam: 1,
    queryFn: ({ pageParam }) => listarEspacios({ page: pageParam, pageSize: 20 }),
    getNextPageParam: siguientePaginaEspacios,
    retry: false,
  });
  return { ...query, espacios: unirEspacios(query.data?.pages ?? []) };
}
