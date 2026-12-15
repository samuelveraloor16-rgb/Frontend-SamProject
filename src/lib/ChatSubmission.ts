import { AsistenteRequestError, type ConsultaGroq, type ConsentimientoAsistente, type RespuestaAsistente } from '../api/asistente';
import type { ChatHost } from './ChatHost';
import type { ChatError } from './ChatSessionReducer';
import type { ConsultaAsistenteUniversal, ConsultaUniversalEnCurso, ConsumoAsistenteUniversal,
  HistorialAsistenteUniversal, ResultadoAsistenteUniversal, VistaAsistenteUniversal } from '../api/asistenteUniversal.types';
import { ApiRequestError } from '../api/client';
import { IntentStorageError, type UniversalIntentStore } from './UniversalIntentStore';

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
export type SubmissionState = Readonly<{ phase: 'idle' | 'lectura' | 'retirar' | 'verificando' | 'enviando'; completed: number; waitSeconds: number | null; consent: boolean | null; message: string }>;
export class ChatSubmission {
  private state: SubmissionState = { phase: 'idle', completed: 0, waitSeconds: null, consent: null, message: '' };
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
  /** El servidor decide local/remoto y exige el consentimiento remoto; nunca autoaceptar. */
  enviarPregunta = async (question: string): Promise<boolean> => {
    if (!this.valid() || this.state.phase !== 'idle' || !question.trim() || question.length > 2000) return false;
    const remaining = Math.ceil((this.retryAfterUntil - Date.now()) / 1000);
    if (remaining > 0) { this.update({ waitSeconds: remaining }); return false; }
    this.retryAfterUntil = 0;
    this.update({ waitSeconds: null, message: '' });
    await this.enviar(question); return true;
  };
  leerAviso = () => { if (this.valid() && this.state.phase === 'idle') this.update({ phase: 'lectura' }); };
  abrirRetiro = () => { if (this.valid() && this.state.phase === 'idle') this.update({ phase: 'retirar' }); };
  noAceptar = (): boolean => {
    if (!this.valid() || !['lectura', 'retirar'].includes(this.state.phase)) return false;
    this.update({ phase: 'idle' }); return true;
  };
  /** Exclusivamente tras leer el aviso desde Configuración. No envía preguntas. */
  aceptarAviso = async (): Promise<boolean> => {
    if (!this.valid() || this.state.phase !== 'lectura') return false;
    this.update({ phase: 'verificando', consent: null });
    let success = false;
    try { await this.d.accept(); success = true; } catch { /* Puede haberse aplicado: reconsultar. */ }
    if (!this.valid()) return false;
    const accepted = await this.read();
    if (!this.valid()) return false;
    if (!success || accepted !== true) {
      this.update({ phase: 'idle', message: accepted === null ? this.state.message : 'El estado se actualizó. Revisa el consentimiento en Configuración.' });
      return false;
    }
    this.update({ phase: 'idle' }); return true;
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
  private async enviar(question: string) {
    if (!this.valid()) return;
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
          if (tipo === 'consentimiento') this.update({ consent: null,
            message: 'Para consultar al proveedor se requiere consentimiento vigente. Abre Configuración, lee el aviso de privacidad y decide si deseas aceptarlo. No se reenviará la consulta automáticamente.' });
        }
      }
    } finally {
      if (this.d.authenticated()) { try { await this.d.refresh(); } catch { /* No alterar historial. */ } }
      this.update({ phase: 'idle' });
    }
  }
  dispose = () => { this.disposed = true; this.listeners.clear(); };
}

/** Estado universal compartido: ninguna navegación ni transcripción es autoridad. */
export type UniversalChatState = Readonly<{
  mensajes: readonly { pregunta: string; resultado: ResultadoAsistenteUniversal }[];
  conversacionId: string | null; turno: number; pendiente: boolean; enviando: boolean;
  aviso: string; consumo: ConsumoAsistenteUniversal | null; conflicto: boolean; preparado: boolean; orientacionPendiente: boolean;
  limpieza: 'propio' | 'ajeno' | null;
}>;
type UniversalIntent = Readonly<{ clave: string; body: ConsultaAsistenteUniversal }>;
type UniversalDependencies = {
  vigente: () => boolean;
  usuarioId: string;
  almacen: UniversalIntentStore;
  clave: () => string;
  enviar: (clave: string, body: ConsultaAsistenteUniversal, signal: AbortSignal) => Promise<ResultadoAsistenteUniversal | ConsultaUniversalEnCurso>;
  historial: (id: string, signal: AbortSignal) => Promise<HistorialAsistenteUniversal>;
  consumo: (signal: AbortSignal) => Promise<ConsumoAsistenteUniversal>;
};
const estadoUniversalInicial = (): UniversalChatState => ({ mensajes: [], conversacionId: null, turno: 0,
  pendiente: false, enviando: false, aviso: '', consumo: null, conflicto: false, preparado: false, orientacionPendiente: false, limpieza: null });

export class ChatUniversalSubmission {
  private state = estadoUniversalInicial();
  private intent: UniversalIntent | null = null;
  private generation = 0;
  private disposed = false;
  private sending = false;
  private preparing = false;
  private incierta = false;
  private historialRevisado = false;
  private checkpointRevocado: string | null = null;
  private consumeGeneration = 0;
  private controller: AbortController | null = null;
  private readonly listeners = new Set<() => void>();
  constructor(private readonly d: UniversalDependencies) {}
  subscribe = (fn: () => void) => { this.listeners.add(fn); return () => { this.listeners.delete(fn); }; };
  getSnapshot = () => this.state;
  private update(patch: Partial<UniversalChatState>) {
    if (!this.disposed && this.d.vigente()) { this.state = { ...this.state, ...patch }; this.listeners.forEach(fn => fn()); }
  }
  private valid(generation: number) { return !this.disposed && this.d.vigente() && generation === this.generation; }
  /** Antes de permitir una intención nueva, comprobar si existe una no resuelta. */
  iniciar = async (): Promise<boolean> => {
    if (this.disposed || !this.d.vigente() || this.preparing || this.sending) return false;
    const generation = this.generation; this.preparing = true;
    let checkpointId: string | null = null, intentoComprobado = false;
    try {
      const saved = await this.d.almacen.leer(this.d.usuarioId);
      intentoComprobado = true;
      const checkpoint = await this.d.almacen.leerCheckpoint(this.d.usuarioId);
      checkpointId = checkpoint?.conversacionId ?? null;
      if (!this.valid(generation)) return false;
      let mensajes: UniversalChatState['mensajes'] = [];
      let conversacionId = checkpoint?.conversacionId ?? null, turno = checkpoint?.turno ?? 0;
      if (checkpoint) {
        const history = await this.d.historial(checkpoint.conversacionId, new AbortController().signal);
        if (!this.valid(generation)) return false;
        const last = history.mensajes[history.mensajes.length - 1];
        if (!last || last.resultado.conversacionId !== checkpoint.conversacionId || last.resultado.turno < checkpoint.turno) throw new Error('Historial no verificable');
        mensajes = history.mensajes; conversacionId = checkpoint.conversacionId; turno = last.resultado.turno;
      }
      if (saved) {
        this.intent = { clave: saved.clave, body: saved.body }; this.incierta = true;
        this.update({ preparado: true, pendiente: true, mensajes, conversacionId: conversacionId ?? saved.body.conversacionId ?? null,
          turno: turno || saved.body.turnoAnterior || 0, aviso: 'Hay una consulta anterior sin confirmar. Puedes reintentarla con la misma clave.' });
      } else this.update({ preparado: true, mensajes, conversacionId, turno, aviso: '' });
    } catch (error) {
      if (this.valid(generation)) {
        const revocado = checkpointId && error instanceof ApiRequestError && (error.statusCode === 403 || error.statusCode === 404);
        this.checkpointRevocado = revocado ? checkpointId : null;
        this.update({ preparado: false, mensajes: [], conversacionId: null, turno: 0,
          limpieza: revocado ? 'propio' : intentoComprobado && error instanceof IntentStorageError && error.motivo === 'otra_cuenta' ? 'ajeno' : null,
          aviso: revocado ? 'La conversación ya no está disponible. Puedes retirar su referencia local sin borrar consultas pendientes.'
            : error instanceof IntentStorageError && error.motivo === 'otra_cuenta' ? 'Hay datos de otra cuenta en este dispositivo. No se mostrará su contenido.'
              : 'No se pudo comprobar la consulta guardada. No se enviarán consultas nuevas.' });
      }
    } finally { this.preparing = false; }
    return this.valid(generation);
  };
  /** Solo invocar tras confirmación explícita; no elimina intenciones pendientes. */
  limpiarReferencia = async (): Promise<boolean> => {
    if (!this.d.vigente() || this.preparing || this.sending || !this.state.limpieza) return false;
    const generation = this.generation, kind = this.state.limpieza, id = this.checkpointRevocado;
    this.preparing = true;
    try {
      if (kind === 'propio' && id) await this.d.almacen.limpiarCheckpointPropio(this.d.usuarioId, id);
      else if (kind === 'ajeno') await this.d.almacen.limpiarCheckpointAjeno(this.d.usuarioId);
      else return false;
      if (!this.valid(generation)) return false;
      this.checkpointRevocado = null; this.update({ limpieza: null });
    } catch {
      this.update({ aviso: 'No se pudo retirar la referencia. La consulta pendiente de otra cuenta no se borra.' }); return false;
    } finally { this.preparing = false; }
    await this.iniciar(); return this.state.preparado;
  };
  preguntar = async (pregunta: string, vista: VistaAsistenteUniversal): Promise<boolean> => {
    if (this.disposed || !this.d.vigente() || !this.state.preparado || this.preparing || this.sending || this.intent || this.state.conflicto || !pregunta.trim() || pregunta.length > 2000) return false;
    this.preparing = true;
    const generation = this.generation;
    let clave: string;
    try { clave = this.d.clave(); } catch { this.preparing = false; this.update({ aviso: 'No se pudo preparar una consulta segura.' }); return false; }
    const copiaVista: VistaAsistenteUniversal = 'id' in vista ? { tipo: vista.tipo, id: vista.id } : { tipo: vista.tipo };
    const body: ConsultaAsistenteUniversal = this.state.conversacionId && this.state.turno > 0
      ? { pregunta, vista: copiaVista, conversacionId: this.state.conversacionId, turnoAnterior: this.state.turno }
      : { pregunta, vista: copiaVista };
    try { await this.d.almacen.guardar({ version: 1, usuarioId: this.d.usuarioId, clave, body }); }
    catch (error) {
      this.preparing = false;
      this.update({ preparado: false, aviso: error instanceof IntentStorageError && error.motivo === 'demasiado_grande'
        ? 'La consulta y sus datos de contexto superan el límite de almacenamiento seguro. No se ha enviado. Comprueba el almacenamiento y reduce el texto o el contexto antes de reintentar.'
        : 'No se pudo guardar la consulta de forma segura. El almacenamiento del dispositivo podría no estar disponible o rechazar su tamaño. No se ha enviado. Comprueba el almacenamiento y, si el problema continúa, reduce el texto.' });
      return false;
    }
    this.preparing = false;
    if (!this.valid(generation)) return false;
    this.intent = { clave, body };
    await this.ejecutar(); return true;
  };
  reintentar = async (): Promise<void> => {
    if (!this.intent || !this.state.preparado || this.sending || this.state.conflicto || !this.d.vigente()) return;
    await this.ejecutar();
  };
  private async ejecutar(): Promise<void> {
    const intent = this.intent;
    if (!intent || this.sending || !this.d.vigente()) return;
    this.sending = true;
    const generation = this.generation;
    const controller = new AbortController(); this.controller = controller;
    this.update({ enviando: true, pendiente: true, aviso: '' });
    let timer: ReturnType<typeof setTimeout> | undefined;
    let resultadoConfirmado: ResultadoAsistenteUniversal | null = null;
    try {
      const result = await Promise.race([this.d.enviar(intent.clave, intent.body, controller.signal), new Promise<never>((_, reject) => {
        timer = setTimeout(() => { controller.abort(); reject(new Error('timeout')); }, 20000);
      })]);
      if (!this.valid(generation)) return;
      if ('estado' in result) { this.incierta = true; this.update({ aviso: 'La consulta sigue en curso. Puedes reintentar la misma solicitud.', pendiente: true }); return; }
      if (result.conversacionId === null) {
        this.update({ mensajes: [...this.state.mensajes, { pregunta: intent.body.pregunta, resultado: result }],
          pendiente: true, orientacionPendiente: true, aviso: 'Confirma que leíste esta orientación para continuar.' });
        return;
      }
      resultadoConfirmado = result;
      await this.d.almacen.confirmar(this.d.usuarioId, intent.clave, result.conversacionId, result.turno);
      if (!this.valid(generation)) return;
      this.intent = null;
      this.incierta = false;
      this.update({ mensajes: [...this.state.mensajes, { pregunta: intent.body.pregunta, resultado: result }],
        conversacionId: result.conversacionId, turno: result.turno, pendiente: false, aviso: '' });
    } catch (e) {
      if (!this.valid(generation)) return;
      if (resultadoConfirmado) {
        const reconciliacion = await this.reconciliarCheckpoint(resultadoConfirmado, generation);
        if (reconciliacion === 'resuelto') return;
        if (reconciliacion === 'checkpoint') {
          this.intent = null;
          this.update({ preparado: false, pendiente: false, mensajes: [], conversacionId: null, turno: 0,
            aviso: 'La consulta quedó registrada. Comprueba el historial antes de continuar; no se reenviará.' });
          return;
        }
      }
      if (!this.valid(generation)) return;
      const status = e instanceof ApiRequestError ? e.statusCode : 0;
      const retry = e instanceof ApiRequestError && status === 429 && Number.isSafeInteger(e.retryAfterSeconds)
        && e.retryAfterSeconds !== null && e.retryAfterSeconds >= 0 ? ` Espera indicada por el servidor: ${e.retryAfterSeconds} segundos.` : '';
      if (status === 403 || status === 404 || status === 401) {
        this.update({ mensajes: [], conversacionId: null, turno: 0, consumo: null,
          pendiente: true, preparado: false, aviso: 'La conversación ya no está disponible o no tienes acceso. La consulta puede haber consumido cuota.' });
      } else if (status === 409) {
        this.historialRevisado = false;
        this.update({ conflicto: true, pendiente: true, aviso: 'La conversación cambió. Consulta el historial antes de continuar.' });
      } else if ((status === 400 || status === 429) && !this.incierta) {
        try { await this.d.almacen.resolver(this.d.usuarioId, intent.clave); }
        catch { this.incierta = true; this.update({ pendiente: true, preparado: false, aviso: 'No se pudo confirmar la limpieza de la consulta guardada.' }); return; }
        if (!this.valid(generation)) return;
        this.intent = null; this.update({ pendiente: false, aviso: `${e instanceof ApiRequestError ? e.message : 'No se pudo completar la consulta.'}${retry}` });
      } else {
        this.incierta = true;
        this.update({ pendiente: true, aviso: `No se pudo confirmar el resultado. Puede haberse consumido cuota; reintenta la misma solicitud.${retry}` });
      }
    } finally {
      if (timer) clearTimeout(timer);
      if (this.valid(generation)) { this.sending = false; this.controller = null; this.update({ enviando: false }); void this.actualizarConsumo(); }
    }
  }
  private async reconciliarCheckpoint(result: ResultadoAsistenteUniversal, generation: number): Promise<'resuelto' | 'checkpoint' | 'incierto'> {
    let checkpointConfirmado = false;
    try {
      const pending = await this.d.almacen.leer(this.d.usuarioId);
      const checkpoint = await this.d.almacen.leerCheckpoint(this.d.usuarioId);
      if (!this.valid(generation) || pending || !checkpoint || checkpoint.conversacionId !== result.conversacionId || checkpoint.turno < result.turno) return 'incierto';
      checkpointConfirmado = true;
      const history = await this.d.historial(checkpoint.conversacionId, new AbortController().signal);
      if (!this.valid(generation)) return 'incierto';
      const last = history.mensajes[history.mensajes.length - 1];
      if (!last || last.resultado.conversacionId !== checkpoint.conversacionId || last.resultado.turno < checkpoint.turno) return 'checkpoint';
      this.intent = null; this.incierta = false;
      this.update({ mensajes: history.mensajes, conversacionId: checkpoint.conversacionId, turno: last.resultado.turno,
        pendiente: false, aviso: 'Resultado recuperado desde el historial autorizado.' });
      return 'resuelto';
    } catch { return checkpointConfirmado ? 'checkpoint' : 'incierto'; }
  }
  actualizarConsumo = async (): Promise<void> => {
    if (this.disposed || !this.d.vigente()) return;
    const generation = this.generation, serial = ++this.consumeGeneration, controller = new AbortController();
    try { const value = await this.d.consumo(controller.signal); if (this.valid(generation) && serial === this.consumeGeneration) this.update({ consumo: value }); }
    catch { if (this.valid(generation) && serial === this.consumeGeneration) this.update({ consumo: null }); }
  };
  reconocerOrientacion = async (): Promise<boolean> => {
    const intent = this.intent, generation = this.generation;
    if (!intent || !this.state.orientacionPendiente || this.sending || this.preparing || !this.d.vigente()) return false;
    this.preparing = true;
    try { await this.d.almacen.resolver(this.d.usuarioId, intent.clave); }
    catch { this.update({ preparado: false, aviso: 'No se pudo confirmar la limpieza de la consulta guardada.' }); return false; }
    finally { this.preparing = false; }
    if (!this.valid(generation)) return false;
    this.intent = null; this.incierta = false;
    this.update({ pendiente: false, orientacionPendiente: false, aviso: '' }); return true;
  };
  recuperarHistorial = async (): Promise<void> => {
    const id = this.state.conversacionId;
    if (!id || !this.d.vigente() || this.sending) return;
    const generation = this.generation, controller = new AbortController();
    try {
      const data = await this.d.historial(id, controller.signal);
      if (!this.valid(generation) || this.state.conversacionId !== id) return;
      const last = data.mensajes[data.mensajes.length - 1];
      if (!last || last.resultado.conversacionId !== id || last.resultado.turno < 1) {
        this.update({ aviso: 'No se pudo verificar la revisión del historial. La consulta sigue sin resolverse.' }); return;
      }
      this.historialRevisado = true;
      this.update({ mensajes: data.mensajes, turno: last.resultado.turno,
        aviso: 'Historial actualizado. La consulta anterior requiere revisión.', conflicto: true });
    } catch (e) {
      if (!this.valid(generation)) return;
      if (e instanceof ApiRequestError && (e.statusCode === 403 || e.statusCode === 404)) {
        this.update({ mensajes: [], conversacionId: null, turno: 0, pendiente: !!this.intent, conflicto: false, preparado: false,
          aviso: 'La conversación ya no está disponible o no tienes acceso. La consulta pendiente no se ha borrado.' });
      } else this.update({ aviso: 'No se pudo comprobar el historial. La consulta anterior sigue sin resolverse.' });
    }
  };
  /** No abandona un resultado incierto. Requiere lectura autorizada y decisión explícita. */
  confirmarResincronizacion = async (): Promise<boolean> => {
    const intent = this.intent, generation = this.generation;
    if (!intent || !this.state.conflicto || !this.historialRevisado || this.incierta || this.preparing || this.sending || !this.d.vigente()) return false;
    this.preparing = true;
    try { await this.d.almacen.resolver(this.d.usuarioId, intent.clave); }
    catch { this.update({ preparado: false, aviso: 'No se pudo confirmar la limpieza de la consulta guardada.' }); return false; }
    finally { this.preparing = false; }
    if (!this.valid(generation)) return false;
    this.intent = null; this.historialRevisado = false;
    this.update({ conflicto: false, pendiente: false, aviso: 'Historial actualizado. Puedes escribir una nueva consulta.' });
    return true;
  };
  dispose = () => { this.disposed = true; this.generation++; this.controller?.abort(); this.intent = null;
    this.state = estadoUniversalInicial(); this.listeners.clear(); };
}
