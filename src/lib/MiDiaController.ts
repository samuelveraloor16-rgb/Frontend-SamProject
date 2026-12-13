import { listarMiDia, type GrupoMiDia, type PaginaMiDia } from '../api/miDia';
import { ApiRequestError } from '../api/client';
import { obtenerTarea } from '../api/tareas';
import { obtenerProyecto } from '../api/proyectos';
import type { Proyecto } from '../api/types';

type Estado = { grupo: GrupoMiDia; datos: PaginaMiDia | null; cargando: boolean;
  error: string | null; noDisponible: boolean; abriendo: string | null };
const inicial = (): Estado => ({ grupo: 'HOY', datos: null, cargando: false, error: null, noDisponible: false, abriendo: null });

/** Una instancia por sello auth + zona + activación. Sin caché compartida/persistencia. */
export class MiDiaController {
  private state = inicial();
  private revision = 0;
  private abort: AbortController | null = null;
  private listeners = new Set<() => void>();
  constructor(readonly zona: string, private vigente: () => boolean) {}
  getSnapshot = () => this.state;
  subscribe = (fn: () => void) => { this.listeners.add(fn); return () => { this.listeners.delete(fn); }; };
  private update(value: Partial<Estado>) { this.state = { ...this.state, ...value }; this.listeners.forEach(fn => fn()); }
  limpiar = () => { this.revision++; this.abort?.abort(); this.abort = null; this.state = inicial(); this.listeners.forEach(fn => fn()); };
  async seleccionar(grupo: GrupoMiDia) {
    if (grupo === this.state.grupo || !this.vigente()) return;
    if (this.state.noDisponible) { this.update({ grupo }); return; }
    await this.cargar(1, grupo);
  }
  async cargar(page = 1, grupo = this.state.grupo) {
    if (!this.vigente()) { this.limpiar(); return; }
    const revision = ++this.revision;
    this.abort?.abort(); this.abort = new AbortController();
    const actual = () => this.vigente() && revision === this.revision;
    this.update({ grupo, datos: null, cargando: true, error: null, noDisponible: false, abriendo: null });
    try {
      const datos = await listarMiDia(this.zona, grupo, page, 20, this.abort.signal);
      if (!actual()) return;
      if (datos.zona !== this.zona || datos.grupo !== grupo || datos.meta.page !== page) throw new Error('Contexto inválido');
      this.update({ datos });
    } catch (error) {
      if (!actual()) return;
      const code = error instanceof ApiRequestError ? error.statusCode : 0;
      this.update({ datos: null, noDisponible: code === 404, error: code === 404
        ? 'Mi día aún no está disponible en este servidor.'
        : code === 401 || code === 403 ? 'No se pudo verificar el acceso. Inicia sesión de nuevo o actualiza.'
          : code === 400 ? 'La zona horaria no está disponible o la consulta no fue aceptada. Revisa la zona del dispositivo y actualiza.'
            : 'No se pudo cargar Mi día. Revisa tu conexión y vuelve a intentarlo.' });
    } finally {
      if (actual()) this.update({ cargando: false });
      else if (revision === this.revision) this.limpiar();
    }
  }
  async paginar(delta: -1 | 1) {
    const meta = this.state.datos?.meta;
    if (this.state.cargando || this.state.abriendo || !meta) return;
    const page = meta.page + delta;
    if (page >= 1 && page <= meta.totalPaginas) await this.cargar(page);
  }
  async abrir(id: string, navegar: (id: string, proyecto: Proyecto) => void) {
    if (!this.vigente() || this.state.cargando || this.state.abriendo || !this.state.datos?.items.some(t => t.id === id)) return;
    const revision = this.revision;
    const actual = () => this.vigente() && revision === this.revision;
    this.update({ abriendo: id });
    try {
      const tarea = await obtenerTarea(id);
      if (!actual()) return;
      const proyecto = await obtenerProyecto(tarea.proyectoId);
      if (!actual()) return;
      if (tarea.id !== id || proyecto.id !== tarea.proyectoId || typeof proyecto.archivado !== 'boolean') throw new Error('Contexto inválido');
      navegar(id, proyecto);
    } catch {
      if (actual()) this.update({ datos: null, error: 'No se pudo verificar el acceso a la tarea. Actualiza Mi día.' });
    } finally {
      if (actual()) this.update({ abriendo: null });
      else if (revision === this.revision) this.limpiar();
    }
  }
}
