import { request } from '../api/client';
import type { SessionController, SelloSesion } from '../auth/SessionController';
import type { ChatAccessTicket } from './ChatLifecycleAdapter';
import type { ChatHost } from './ChatHost';

type SessionInput = Pick<SessionController, 'capturarSesion' | 'esSesionActual'>;
type Dependencies = {
  get: (path: string) => Promise<unknown>;
  schedule: (callback: () => void) => () => void;
};
type Binding = { ticket: ChatAccessTicket; sello: SelloSesion; cancel: () => void };
const object = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const id = (value: unknown): value is string => typeof value === 'string' && value.trim().length > 0;
const same = (a: SelloSesion, b: SelloSesion) => a.usuarioId === b.usuarioId
  && a.generation === b.generation && a.tokenVersion === b.tokenVersion;
const defaults: Dependencies = {
  get: path => request<unknown>(path, { method: 'GET' }),
  // Deadline local de comprobación, NO plazo del core/proveedor. Cancelación lógica:
  // no abortar fetch ni suprimir el comportamiento 401 preexistente del cliente.
  schedule: callback => { const timer = setTimeout(callback, 15000); return () => clearTimeout(timer); },
};

/** Productor aislado; no monta UI/provider ni abre tickets automáticamente.
 * Dos GET autenticados sin TanStack/cache de acceso. Evidencia puntual NO atómica,
 * no autorización permanente ni detector de revocación remota. Sin transporte IA.
 */
export class ChatAccessConfirmation {
  private disposed = false;
  private readonly attempted = new WeakSet<ChatAccessTicket>();
  private readonly bindings = new Set<Binding>();
  private confirmed: Binding | null = null;
  constructor(private readonly host: ChatHost, private readonly session: SessionInput,
    private readonly d: Dependencies = defaults) {}

  confirmar(ticket: ChatAccessTicket, sello: SelloSesion): Promise<boolean> {
    if (this.disposed || this.attempted.has(ticket)) return Promise.resolve(false);
    this.attempted.add(ticket);
    // Copia de sello, nunca de JWT/headers. Mantener el ticket ORIGINAL por identidad.
    const original = Object.freeze({ ...sello });
    const current = () => {
      const now = this.session.capturarSesion();
      return !this.disposed && !!now && same(now, original) && same(ticket.context, original)
        && this.session.esSesionActual(original) && this.session.esSesionActual(ticket.context);
    };
    if (!current()) {
      this.host.invalidarTicket(ticket, original);
      return Promise.resolve(false);
    }
    return new Promise<boolean>(resolve => {
      let pending = true;
      let clearDeadline = () => {};
      const binding: Binding = { ticket, sello: original, cancel: () => finish(false) };
      const finish = (success: boolean) => {
        if (!pending) return;
        pending = false;
        clearDeadline();
        this.bindings.delete(binding);
        if (!success) {
          this.host.invalidarTicket(ticket, original);
        } else this.confirmed = binding;
        resolve(success);
      };
      this.bindings.add(binding);
      clearDeadline = this.d.schedule(() => finish(false));
      const read = async () => {
        try {
          if (!pending || !current()) { finish(false); return; }
          const project = await this.d.get(`/proyectos/${encodeURIComponent(ticket.context.proyectoId)}`);
          if (!pending) return;
          if (!current() || !object(project) || project.id !== ticket.context.proyectoId
            || !id(project.espacioId)) { finish(false); return; }
          // El proyecto NO contiene el flag. No asumir true ni tomarlo de caché.
          const spaceId = project.espacioId;
          const space = await this.d.get(`/espacios/${encodeURIComponent(spaceId)}`);
          if (!pending) return;
          if (!current() || !object(space) || space.id !== spaceId
            || space.asistenteActivo !== true) { finish(false); return; }
          finish(this.host.confirmarAcceso(ticket, original));
        } catch {
          // Ningún cuerpo/error crudo llega al reducer/historial. Todo fallo cerrado.
          finish(false);
        }
      };
      void read();
    });
  }

  /** Notificación explícita ligada a la comprobación original; no detecta red. */
  revocar(ticket: ChatAccessTicket, sello: SelloSesion): boolean {
    if (this.disposed) return false;
    const applied = this.host.invalidarTicket(ticket, sello);
    if (this.confirmed?.ticket === ticket && same(this.confirmed.sello, sello)) this.confirmed = null;
    for (const binding of this.bindings) {
      if (binding.ticket === ticket && same(binding.sello, sello)) {
        binding.cancel(); this.bindings.delete(binding);
      }
    }
    return applied;
  }

  /** Desmontaje del consumidor: purga solo sus tickets, sin dispose del Host compartido.
   * No promete cancelar HTTP en curso ni revocar una credencial en servidor. */
  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    for (const binding of this.bindings) {
      binding.cancel();
      this.host.invalidarTicket(binding.ticket, binding.sello);
    }
    this.bindings.clear();
    if (this.confirmed) this.host.invalidarTicket(this.confirmed.ticket, this.confirmed.sello);
    this.confirmed = null;
  }
}
