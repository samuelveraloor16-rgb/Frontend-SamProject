import type { SessionController, SelloSesion } from '../auth/SessionController';
import { ChatLifecycleAdapter, type ChatAccessTicket } from './ChatLifecycleAdapter';
import type { ChatCommand, ChatError } from './ChatSessionReducer';

export type ChatHostAuth = Pick<SessionController, 'capturarSesion' | 'esSesionActual'> & {
  subscribeSesion: SessionController['subscribe'];
};

/** Montaje local, sin transporte. Abrir expresa voluntad, NO acredita permisos.
 * Cada montaje posee su adapter; no transferir tickets/comandos entre montajes. */
export class ChatHost {
  private readonly adapter: ChatLifecycleAdapter;
  private unsubscribe: (() => void) | null = null;
  private disposed = false;
  private ticket: ChatAccessTicket | null = null;
  private readonly listeners = new Set<() => void>();
  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => { this.listeners.delete(listener); };
  };
  private notify() { this.listeners.forEach(listener => listener()); }
  private readonly commands = new WeakSet<ChatCommand>();
  constructor(private readonly auth: ChatHostAuth) {
    this.adapter = new ChatLifecycleAdapter(auth);
    this.unsubscribe = auth.subscribeSesion(() => {
      if (this.disposed) return;
      this.adapter.sincronizar();
      if (this.ticket && !auth.esSesionActual(this.ticket.context)) this.ticket = null;
      this.notify();
    });
    this.adapter.sincronizar();
  }
  getSnapshot = () => this.adapter.getSnapshot();
  abrirChat = (proyectoId: string): ChatAccessTicket | null => {
    if (this.disposed) return null;
    this.ticket = this.adapter.seleccionarProyecto(proyectoId);
    this.notify();
    return this.ticket;
  };
  /** Solo tras comprobación REAL puntual de acceso y flag habilitado.
   * Abrir/foco por sí solos no acreditan permisos. */
  confirmarAcceso = (ticket: ChatAccessTicket, sello: SelloSesion): boolean => {
    if (this.disposed || ticket !== this.ticket || !this.adapter.autorizar(ticket, sello)) return false;
    // Conservar la identidad también abierta: una revocación de ESTA comprobación
    // puede limpiarla sin alcanzar una apertura posterior del mismo contexto.
    const opened = this.adapter.abrir();
    this.notify();
    return opened;
  };
  /** Sin efectos para tickets/sellos obsoletos, incluso ABA del mismo contexto.
   * No sustituye los cierres globales ni detecta revocaciones remotas. */
  invalidarTicket = (ticket: ChatAccessTicket, sello: SelloSesion): boolean => {
    if (this.disposed || ticket !== this.ticket
      || ticket.context.usuarioId !== sello.usuarioId
      || ticket.context.generation !== sello.generation
      || ticket.context.tokenVersion !== sello.tokenVersion
      || !this.auth.esSesionActual(sello) || !this.auth.esSesionActual(ticket.context)) return false;
    this.ticket = null;
    this.adapter.accesoInvalidado();
    this.notify();
    return true;
  };
  cerrarChat = () => {
    if (this.disposed) return;
    this.ticket = null;
    // Retirar también cualquier autorización pendiente; cerrar no permite que un
    // callback de comprobación anterior reabra la conversación.
    this.adapter.accesoInvalidado();
    this.notify();
  };
  notificarRevocacion = () => this.cerrarChat();
  preguntar = (texto: string): ChatCommand | null => {
    if (this.disposed) return null;
    const command = this.adapter.preguntar(texto);
    if (command) this.commands.add(command);
    this.notify();
    return command;
  };
  respuesta = (command: ChatCommand, texto: string): boolean => {
    const applied = !this.disposed && this.commands.has(command) && this.adapter.respuesta(command, texto);
    if (applied) this.notify();
    return applied;
  };
  error = (command: ChatCommand, codigo: ChatError): boolean => {
    const applied = !this.disposed && this.commands.has(command) && this.adapter.error(command, codigo);
    if (applied) this.notify();
    return applied;
  };
  dispose = () => {
    if (this.disposed) return;
    this.disposed = true;
    this.unsubscribe?.();
    this.unsubscribe = null;
    this.ticket = null;
    this.adapter.dispose();
    this.notify();
    this.listeners.clear();
  };
}
