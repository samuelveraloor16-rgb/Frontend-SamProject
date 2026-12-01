import type { SessionController, SelloSesion } from '../auth/SessionController';
import {
  initialChatState, reduceChatSession,
  type ChatCommand, type ChatContext, type ChatError, type ChatEvent,
} from './ChatSessionReducer';

type SessionInput = Pick<SessionController, 'capturarSesion' | 'esSesionActual'>;
export type ChatAccessTicket = Readonly<{ serial: bigint; context: ChatContext }>;
const same = (a: SelloSesion, b: SelloSesion) => a.usuarioId === b.usuarioId
  && a.generation === b.generation && a.tokenVersion === b.tokenVersion;

/** Aislado: no suscribe, monta, consulta red ni modifica Auth. El host notifica
 * selección/revocación explícitamente; el sello local no acredita acceso servidor.
 * Conservar esta instancia mientras puedan llegar callbacks de sus operaciones.
 */
export class ChatLifecycleAdapter {
  private state = initialChatState();
  private disposed = false;
  private serial = BigInt(0);
  private ticket: ChatAccessTicket | null = null;
  private authorized: ChatContext | null = null;
  constructor(private readonly session: SessionInput) {}

  private dispatch(event: ChatEvent) {
    const transition = reduceChatSession(this.state, event);
    this.state = transition.state;
    return transition;
  }
  private invalidate(tipo: 'contexto' | 'logout' | 'acceso-invalidado') {
    this.serial += BigInt(1);
    this.ticket = null;
    this.authorized = null;
    if (tipo === 'contexto') this.dispatch({ tipo, context: null });
    else this.dispatch({ tipo });
  }
  /** Invocación explícita desde el host; también se ejecuta antes de cada entrada. */
  sincronizar() {
    if (this.disposed) return;
    const context = this.authorized ?? this.ticket?.context;
    if (context && !this.session.esSesionActual(context)) this.invalidate('logout');
  }
  getSnapshot() { this.sincronizar(); return this.state; }

  /** Antes de iniciar una comprobación de acceso nueva, no después de esperarla.
   * El host obtiene proyectoId de la selección/ruta real; no de una respuesta tardía.
   */
  seleccionarProyecto(proyectoId: string): ChatAccessTicket | null {
    if (this.disposed) return null;
    this.invalidate('contexto');
    const sello = this.session.capturarSesion();
    if (!sello || !this.session.esSesionActual(sello) || !proyectoId.trim()) return null;
    const context = Object.freeze({ usuarioId: sello.usuarioId, generation: sello.generation,
      tokenVersion: sello.tokenVersion, proyectoId });
    this.ticket = Object.freeze({ serial: this.serial, context });
    return this.ticket;
  }
  /** Solo tras acceso autorizado nuevo y explícito del host. No realiza esa consulta.
   * Identidad del ticket evita ABA y resultados de autorizaciones fuera de orden.
   */
  autorizar(ticket: ChatAccessTicket, sello: SelloSesion): boolean {
    this.sincronizar();
    if (this.disposed || ticket !== this.ticket || !same(ticket.context, sello)
      || !this.session.esSesionActual(sello)) return false;
    this.authorized = ticket.context;
    this.ticket = null;
    return true;
  }
  abrir(): boolean {
    this.sincronizar();
    if (this.disposed || !this.authorized) return false;
    return this.dispatch({ tipo: 'abrir', context: this.authorized }).resultado === 'aplicado';
  }
  cerrar() { if (!this.disposed) this.dispatch({ tipo: 'cerrar' }); }
  logout() { if (!this.disposed) this.invalidate('logout'); }
  accesoInvalidado() { if (!this.disposed) this.invalidate('acceso-invalidado'); }
  preguntar(texto: string): ChatCommand | null {
    this.sincronizar();
    if (this.disposed || !this.authorized) return null;
    return this.dispatch({ tipo: 'preguntar', context: this.authorized, texto }).command;
  }
  respuesta(command: ChatCommand, texto: string): boolean {
    this.sincronizar();
    return !this.disposed && this.dispatch({ tipo: 'respuesta', context: command.context,
      token: command.token, texto }).resultado === 'aplicado';
  }
  error(command: ChatCommand, codigo: ChatError): boolean {
    this.sincronizar();
    return !this.disposed && this.dispatch({ tipo: 'error', context: command.context,
      token: command.token, codigo }).resultado === 'aplicado';
  }
  dispose() {
    if (this.disposed) return;
    this.invalidate('acceso-invalidado');
    this.disposed = true;
  }
}
