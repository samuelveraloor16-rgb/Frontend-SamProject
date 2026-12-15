import type { ConsultaAsistenteUniversal } from '../api/asistenteUniversal.types';

/** Puerto sin JWT: una sola intención pendiente por dispositivo, vinculada al actor. */
export type IntentRecord = Readonly<{ version: 1; usuarioId: string; clave: string; body: ConsultaAsistenteUniversal }>;
export type ConversationCheckpoint = Readonly<{ version: 1; usuarioId: string; conversacionId: string; turno: number }>;
export type IntentStoragePort = { get: () => Promise<string | null>; set: (value: string) => Promise<void>; remove: () => Promise<void>;
  getCheckpoint: () => Promise<string | null>; setCheckpoint: (value: string) => Promise<void>; removeCheckpoint: () => Promise<void> };
export class IntentStorageError extends Error {
  constructor(readonly motivo: 'no_disponible' | 'otra_cuenta' | 'pendiente' | 'demasiado_grande' | 'invalido') {
    super('No se pudo proteger o recuperar la consulta pendiente.'); this.name = 'IntentStorageError';
  }
}
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const record = (x: unknown): x is Record<string, unknown> => !!x && typeof x === 'object' && !Array.isArray(x);
function parse(raw: string): IntentRecord {
  let value: unknown;
  try { value = JSON.parse(raw); } catch { throw new IntentStorageError('invalido'); }
  if (!record(value) || Object.keys(value).length !== 4 || value.version !== 1 || typeof value.usuarioId !== 'string' || !value.usuarioId.trim()
    || typeof value.clave !== 'string' || !uuid.test(value.clave) || !record(value.body)) throw new IntentStorageError('invalido');
  const body = value.body;
  if (typeof body.pregunta !== 'string' || !body.pregunta.trim() || body.pregunta.length > 2000 || !record(body.vista)) throw new IntentStorageError('invalido');
  const v = body.vista;
  if ((v.tipo === 'INICIO' || v.tipo === 'MI_DIA') ? Object.keys(v).length !== 1
    : !['ESPACIO', 'PROYECTO', 'TAREA'].includes(v.tipo as string) || typeof v.id !== 'string' || !v.id.trim() || Object.keys(v).length !== 2) throw new IntentStorageError('invalido');
  const continuation = body.conversacionId !== undefined || body.turnoAnterior !== undefined;
  if (Object.keys(body).length !== (continuation ? 4 : 2) || (continuation && (typeof body.conversacionId !== 'string'
    || !uuid.test(body.conversacionId) || !Number.isSafeInteger(body.turnoAnterior) || (body.turnoAnterior as number) < 1))) throw new IntentStorageError('invalido');
  return value as unknown as IntentRecord;
}
function parseCheckpoint(raw: string): ConversationCheckpoint {
  let value: unknown;
  try { value = JSON.parse(raw); } catch { throw new IntentStorageError('invalido'); }
  if (!record(value) || Object.keys(value).length !== 4 || value.version !== 1 || typeof value.usuarioId !== 'string' || !value.usuarioId.trim()
    || typeof value.conversacionId !== 'string' || !uuid.test(value.conversacionId) || !Number.isSafeInteger(value.turno)
    || (value.turno as number) < 1) throw new IntentStorageError('invalido');
  return value as unknown as ConversationCheckpoint;
}

/** Las operaciones se serializan para evitar guardar/borrar fuera de orden. */
export class UniversalIntentStore {
  private queue: Promise<void> = Promise.resolve();
  constructor(private readonly port: IntentStoragePort) {}
  private serial<T>(op: () => Promise<T>): Promise<T> {
    const result = this.queue.then(op, op); this.queue = result.then(() => undefined, () => undefined); return result;
  }
  leer = (usuarioId: string): Promise<IntentRecord | null> => this.serial(async () => {
    try {
      const raw = await this.port.get(); if (raw === null) return null;
      const value = parse(raw); if (value.usuarioId !== usuarioId) throw new IntentStorageError('otra_cuenta');
      return value;
    } catch (error) { if (error instanceof IntentStorageError) throw error; throw new IntentStorageError('no_disponible'); }
  });
  guardar = (value: IntentRecord): Promise<void> => this.serial(async () => {
    const raw = JSON.stringify(value); parse(raw);
    // Límite defensivo del registro completo, no límite de SecureStore ni del DTO.
    // La plataforma puede rechazar valores menores; el error nativo se trata abajo.
    if (new TextEncoder().encode(raw).length > 65536) throw new IntentStorageError('demasiado_grande');
    try {
      const previous = await this.port.get();
      if (previous !== null) {
        const existing = parse(previous);
        if (existing.usuarioId !== value.usuarioId) throw new IntentStorageError('otra_cuenta');
        if (previous !== raw) throw new IntentStorageError('pendiente');
        return;
      }
      await this.port.set(raw);
      if (await this.port.get() !== raw) throw new IntentStorageError('no_disponible');
    } catch (error) { if (error instanceof IntentStorageError) throw error; throw new IntentStorageError('no_disponible'); }
  });
  resolver = (usuarioId: string, clave: string): Promise<void> => this.serial(async () => {
    try {
      const raw = await this.port.get(); if (raw === null) return;
      const current = parse(raw);
      if (current.usuarioId !== usuarioId) throw new IntentStorageError('otra_cuenta');
      if (current.clave !== clave) throw new IntentStorageError('pendiente');
      await this.port.remove();
      if (await this.port.get() !== null) throw new IntentStorageError('no_disponible');
    } catch (error) { if (error instanceof IntentStorageError) throw error; throw new IntentStorageError('no_disponible'); }
  });
  leerCheckpoint = (usuarioId: string): Promise<ConversationCheckpoint | null> => this.serial(async () => {
    try {
      const raw = await this.port.getCheckpoint(); if (raw === null) return null;
      const current = parseCheckpoint(raw); if (current.usuarioId !== usuarioId) throw new IntentStorageError('otra_cuenta');
      return current;
    } catch (error) { if (error instanceof IntentStorageError) throw error; throw new IntentStorageError('no_disponible'); }
  });
  /** No borra ninguna intención; requiere decisión explícita y checkpoint esperado. */
  limpiarCheckpointPropio = (usuarioId: string, conversacionId: string): Promise<void> => this.serial(async () => {
    try {
      const raw = await this.port.getCheckpoint(); if (raw === null) return;
      const saved = parseCheckpoint(raw);
      if (saved.usuarioId !== usuarioId) throw new IntentStorageError('otra_cuenta');
      if (saved.conversacionId !== conversacionId) throw new IntentStorageError('pendiente');
      await this.port.removeCheckpoint();
      if (await this.port.getCheckpoint() !== null) throw new IntentStorageError('no_disponible');
    } catch (error) { if (error instanceof IntentStorageError) throw error; throw new IntentStorageError('no_disponible'); }
  });
  /** Puede descartarse un checkpoint ajeno, nunca su intención incierta. */
  limpiarCheckpointAjeno = (usuarioId: string): Promise<void> => this.serial(async () => {
    try {
      const raw = await this.port.getCheckpoint(); if (raw === null) return;
      const saved = parseCheckpoint(raw);
      if (saved.usuarioId === usuarioId) throw new IntentStorageError('pendiente');
      const intent = await this.port.get();
      if (intent !== null && parse(intent).usuarioId !== usuarioId) throw new IntentStorageError('otra_cuenta');
      await this.port.removeCheckpoint();
      if (await this.port.getCheckpoint() !== null) throw new IntentStorageError('no_disponible');
    } catch (error) { if (error instanceof IntentStorageError) throw error; throw new IntentStorageError('no_disponible'); }
  });
  /** Checkpoint verificado ANTES de retirar intención; cualquier corte conserva al menos una vía de recuperación. */
  confirmar = (usuarioId: string, clave: string, conversacionId: string, turno: number): Promise<void> => this.serial(async () => {
    try {
      const raw = await this.port.get(); if (raw === null) throw new IntentStorageError('invalido');
      const intent = parse(raw);
      if (intent.usuarioId !== usuarioId) throw new IntentStorageError('otra_cuenta');
      if (intent.clave !== clave) throw new IntentStorageError('pendiente');
      const next: ConversationCheckpoint = { version: 1, usuarioId, conversacionId, turno };
      const encoded = JSON.stringify(next); parseCheckpoint(encoded);
      const previous = await this.port.getCheckpoint();
      if (previous !== null) {
        const current = parseCheckpoint(previous);
        if (current.usuarioId !== usuarioId) throw new IntentStorageError('otra_cuenta');
        if (current.conversacionId !== conversacionId || current.turno > turno) throw new IntentStorageError('pendiente');
      }
      await this.port.setCheckpoint(encoded);
      if (await this.port.getCheckpoint() !== encoded) throw new IntentStorageError('no_disponible');
      await this.port.remove();
      if (await this.port.get() !== null) throw new IntentStorageError('no_disponible');
    } catch (error) { if (error instanceof IntentStorageError) throw error; throw new IntentStorageError('no_disponible'); }
  });
}
