import type { Espacio, Paginated } from '../api/types';
import type { QueryClient } from '@tanstack/react-query';

export function validarNombreEspacio(nombre: string): string | null {
  if (!nombre.trim()) return 'El nombre es obligatorio.';
  return nombre.trim().length > 120 ? 'El nombre admite hasta 120 caracteres.' : null;
}

export function siguientePaginaEspacios(ultima: Paginated<Espacio>): number | undefined {
  return ultima.meta.pagina < ultima.meta.totalPaginas ? ultima.meta.pagina + 1 : undefined;
}

export function unirEspacios(paginas: Paginated<Espacio>[]): Espacio[] {
  const porId = new Map<string, Espacio>();
  for (const pagina of paginas) for (const espacio of pagina.datos) porId.set(espacio.id, espacio);
  return [...porId.values()];
}

export function puedeRenombrarEspacio(espacio: Espacio | null | undefined, confirmado: boolean, denegado: boolean): boolean {
  return confirmado && !denegado && espacio?.miRol === 'ADMINISTRADOR';
}

/** No inserta en páginas ni inventa totales/orden. Conserva los demás espacios. */
export async function actualizarCacheEspacio(client: QueryClient, espacio: Espacio, vigente: () => boolean): Promise<void> {
  if (!vigente()) return;
  await Promise.all([
    client.cancelQueries({ queryKey: ['espacios'] }),
    client.cancelQueries({ queryKey: ['espacio', espacio.id] }),
  ]);
  if (!vigente()) return;
  client.setQueryData(['espacio', espacio.id], espacio);
  await Promise.all([
    client.invalidateQueries({ queryKey: ['espacios'] }),
    client.invalidateQueries({ queryKey: ['espacio', espacio.id] }),
  ]);
}
