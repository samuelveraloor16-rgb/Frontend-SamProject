/**
 * Aplicación de invalidaciones/eliminaciones de caché TanStack tras una
 * escritura de tareas o proyectos. Las claves las decide `accionesProyecto.ts`
 * (probadas de forma focal); aquí solo se aplican.
 */
import type { QueryClient } from '@tanstack/react-query';

type CacheInvalidable = Pick<QueryClient, 'invalidateQueries'>;
type CacheEliminable = Pick<QueryClient, 'removeQueries'>;

export function invalidarClaves(cache: CacheInvalidable, claves: readonly unknown[][]): void {
  for (const queryKey of claves) void cache.invalidateQueries({ queryKey: [...queryKey] });
}

export function eliminarClaves(cache: CacheEliminable, claves: readonly unknown[][]): void {
  for (const queryKey of claves) cache.removeQueries({ queryKey: [...queryKey] });
}
