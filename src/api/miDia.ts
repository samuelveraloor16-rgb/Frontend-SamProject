import { request } from './client';

export type GrupoMiDia = 'VENCIDAS' | 'HOY' | 'PROXIMAS';
export type TareaMiDia = {
  id: string; titulo: string; prioridad: 'BAJA' | 'MEDIA' | 'ALTA' | 'URGENTE';
  estado: 'PENDIENTE' | 'EN_CURSO'; fechaLimite: string | null; vencida: boolean;
  tareaPadreId: string | null;
  proyecto: { id: string; nombre: string }; espacio: { id: string; nombre: string };
};
export type PaginaMiDia = {
  zona: string; corte: string; inicioHoy: string; inicioManana: string; grupo: GrupoMiDia;
  items: TareaMiDia[];
  meta: { page: number; pageSize: number; total: number; totalPaginas: number; sinFechaEnProximas: true };
};

/** Solo parámetros del contrato experimental; ninguna identidad ni alcance aportados. */
export function listarMiDia(zona: string, grupo: GrupoMiDia, page = 1, pageSize = 20, signal?: AbortSignal) {
  if (!zona || !['VENCIDAS', 'HOY', 'PROXIMAS'].includes(grupo)
    || !Number.isInteger(page) || page < 1 || page > 2147483647
    || !Number.isInteger(pageSize) || pageSize < 1 || pageSize > 100) throw new Error('Consulta Mi día inválida');
  const query = new URLSearchParams({ zona, grupo, page: String(page), pageSize: String(pageSize) });
  return request<PaginaMiDia>(`/experimental/mi-dia?${query}`, { signal });
}
