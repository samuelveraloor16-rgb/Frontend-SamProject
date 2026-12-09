import { AsistenteRequestError, type ConsultaGroq, type ConsentimientoAsistente, type RespuestaAsistente } from '../api/asistente';
import type { ChatHost } from './ChatHost';
import type { ChatError } from './ChatSessionReducer';

export async function conPlazoAsistente<T>(run: (signal: AbortSignal) => Promise<T>, ms: number): Promise<T> {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([run(controller.signal), new Promise<never>((_, reject) => {
      timer = setTimeout(() => { controller.abort(); reject(new Error('Respuesta no confirmada.')); }, ms);
    })]);
  } finally { if (timer) clearTimeout(timer); }
}

type Dependencies = {
  host: ChatHost; current: () => boolean; authenticated: () => boolean;
  send: (project: string, body: ConsultaGroq) => Promise<RespuestaAsistente>;
  getConsent: () => Promise<ConsentimientoAsistente>; accept: () => Promise<ConsentimientoAsistente>;
  withdraw: () => Promise<ConsentimientoAsistente>;
  refresh: () => Promise<unknown>; denied: (status: 403 | 404) => void; received: () => void;
};
export type SubmissionState = Readonly<{ phase: 'idle' | 'aviso' | 'lectura' | 'retirar' | 'verificando' | 'enviando'; completed: number; waitSeconds: number | null; consent: boolean | null; message: string }>;
export class ChatSubmission {
  private state: SubmissionState = { phase: 'idle', completed: 0, waitSeconds: null, consent: null, message: '' };
  private question: string | null = null;
  private retryAfterUntil = 0;
  private disposed = false;
  private readonly listeners = new Set<() => void>();
  constructor(private readonly d: Dependencies) {}
  getSnapshot = () => this.state;
  subscribe = (fn: () => void) => { this.listeners.add(fn); return () => { this.listeners.delete(fn); }; };
  private update(patch: Partial<SubmissionState>) {
    if (this.disposed || !this.d.current()) return;
    this.state = { ...this.state, ...patch }; this.listeners.forEach(fn => fn());
  }
  private valid = () => !this.disposed && this.d.current();
  private async read(): Promise<boolean | null> {
    try {
      const value = await this.d.getConsent();
      if (!this.valid()) return null;
      this.update({ consent: value.aceptado, message: '' }); return value.aceptado;
    } catch {
      this.update({ consent: null, message: 'No se pudo verificar el consentimiento vigente. Comprueba tu conexión y vuelve a consultar el estado.' }); return null;
    }
  }
  refrescarConsentimiento = async () => {
    if (!this.valid() || this.state.phase !== 'idle') return;
    this.update({ phase: 'verificando', consent: null });
    await this.read(); this.update({ phase: 'idle' });
  };
  abrirAviso = async (question: string): Promise<boolean> => {
    if (!this.valid() || this.state.phase !== 'idle' || !question.trim() || question.length > 2000) return false;
    const remaining = Math.ceil((this.retryAfterUntil - Date.now()) / 1000);
    if (remaining > 0) { this.update({ waitSeconds: remaining }); return false; }
    this.retryAfterUntil = 0;
    this.question = question; this.update({ phase: 'verificando', consent: null, waitSeconds: null });
    const accepted = await this.read();
    if (!this.valid()) return false;
    if (accepted === null) { this.question = null; this.update({ phase: 'idle' }); return false; }
    if (!accepted) { this.update({ phase: 'aviso' }); return true; }
    await this.enviar(); return true;
  };
  leerAviso = () => { if (this.valid() && this.state.phase === 'idle') this.update({ phase: 'lectura' }); };
  abrirRetiro = () => { if (this.valid() && this.state.phase === 'idle') this.update({ phase: 'retirar' }); };
  noAceptar = (): boolean => {
    if (!this.valid() || !['aviso', 'lectura', 'retirar'].includes(this.state.phase)) return false;
    this.question = null; this.update({ phase: 'idle' }); return true;
  };
  aceptarYEnviar = async (): Promise<boolean> => {
    if (!this.valid() || this.state.phase !== 'aviso' || !this.question) return false;
    this.update({ phase: 'verificando', consent: null });
    let success = false;
    try { await this.d.accept(); success = true; } catch { /* Puede haberse aplicado: reconsultar. */ }
    if (!this.valid()) return false;
    const accepted = await this.read();
    if (!this.valid()) return false;
    if (!success || accepted !== true) {
      this.question = null;
      this.update({ phase: 'idle', message: accepted === null ? this.state.message : 'El estado se actualizó. Revisa tu decisión y envía de nuevo si lo deseas.' });
      return false;
    }
    await this.enviar(); return true;
  };
  confirmarRetiro = async () => {
    if (!this.valid() || this.state.phase !== 'retirar') return;
    this.update({ phase: 'verificando', consent: null });
    let success = false;
    try { await this.d.withdraw(); success = true; } catch { /* Estado incierto: solo lectura, nunca repetir. */ }
    if (!this.valid()) return;
    const accepted = await this.read();
    if (!this.valid()) return;
    this.update({ phase: 'idle', message: accepted === null ? this.state.message : accepted
      ? 'El consentimiento figura activo. Revisa el estado antes de decidir otra acción.'
      : success ? 'Consentimiento retirado. Las solicitudes ya despachadas no se revierten.'
        : 'El consentimiento figura retirado. Las solicitudes ya despachadas no se revierten.' });
  };
  private async enviar() {
    if (!this.valid() || !this.question) return;
    const question = this.question; this.question = null;
    this.update({ phase: 'enviando' });
    const command = this.d.host.preguntar(question);
    if (!command) { this.update({ phase: 'idle' }); return; }
    try {
      if (!this.valid()) return;
      const result = await this.d.send(command.context.proyectoId, { pregunta: question });
      if (this.valid() && this.d.host.respuesta(command, result.respuesta)) {
        this.update({ completed: this.state.completed + 1 }); this.d.received();
      }
    } catch (error) {
      if (this.valid()) {
        const tipo = error instanceof AsistenteRequestError ? error.tipo : 'red';
        const codes: Partial<Record<typeof tipo, ChatError>> = { validacion: 'validacion', limite: 'limite',
          no_disponible: 'no-disponible', desactivado: 'permisos', no_encontrado: 'proyecto', red: 'conexion' };
        const applied = this.d.host.error(command, codes[tipo] ?? 'solicitud');
        if (applied && this.valid()) {
          if (error instanceof AsistenteRequestError && error.statusCode === 429) {
            const seconds = error.retryAfterSeconds;
            // Solo la clase HTTP de throttling identifica un límite compartido. El 429 de
            // negocio también puede ser presupuesto remoto; un GET posterior no lo correlaciona.
            this.retryAfterUntil = error.limiteCompartido && seconds !== null && seconds > 0 ? Date.now() + seconds * 1000 : 0;
            this.update({ waitSeconds: seconds });
          }
          if (tipo === 'desactivado' || tipo === 'no_encontrado') this.d.denied(tipo === 'desactivado' ? 403 : 404);
          if (tipo === 'consentimiento') { await this.read(); this.update({ message: 'Se requiere consentimiento vigente. Revisa el aviso antes de volver a enviar.' }); }
        }
      }
    } finally {
      if (this.d.authenticated()) { try { await this.d.refresh(); } catch { /* No alterar historial. */ } }
      this.update({ phase: 'idle' });
    }
  }
  dispose = () => { this.disposed = true; this.question = null; this.listeners.clear(); };
}
