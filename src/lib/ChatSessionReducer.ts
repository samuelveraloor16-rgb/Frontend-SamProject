/** Núcleo RF27 sin efectos. Conservar el estado cerrado: sus seriales evitan ABA.
 * El host debe entregar cambios de autenticación/acceso antes de otros eventos.
 * Los sellos son correlación local, nunca credenciales ni autorización servidor.
 */
export type ChatContext = Readonly<{
  usuarioId: string; proyectoId: string; generation: number; tokenVersion: number;
}>;
export type ChatOperation = Readonly<{ session: bigint; operation: bigint }>;
export type ChatError = 'conexion' | 'no-disponible' | 'limite' | 'solicitud' | 'validacion' | 'permisos' | 'proyecto';
export type ChatMessage = Readonly<
  { tipo: 'pregunta' | 'respuesta'; texto: string } |
  { tipo: 'error'; codigo: ChatError; texto: string }
>;
export type ChatState = Readonly<{
  serial: bigint;
  session: bigint;
  context: ChatContext | null;
  pending: ChatOperation | null;
  messages: readonly ChatMessage[];
}>;
export type ChatEvent =
  | { tipo: 'abrir'; context: ChatContext }
  | { tipo: 'cerrar' | 'logout' | 'acceso-invalidado' }
  | { tipo: 'contexto'; context: ChatContext | null }
  | { tipo: 'preguntar'; context: ChatContext; texto: string }
  | { tipo: 'respuesta'; context: ChatContext; token: ChatOperation; texto: string }
  | { tipo: 'error'; context: ChatContext; token: ChatOperation; codigo: ChatError };
export type ChatCommand = Readonly<{
  tipo: 'consulta'; context: ChatContext; token: ChatOperation;
  payload: Readonly<{ pregunta: string }>;
}>;
export type ChatTransition = Readonly<{
  state: ChatState; command: ChatCommand | null;
  resultado: 'aplicado' | 'ignorado' | 'invalido' | 'ocupado';
}>;
const errors: Readonly<Record<ChatError, string>> = Object.freeze({
  conexion: 'No se pudo confirmar la respuesta. Revisa tu conexión. El intento puede haber consumido cuota; no se reenviará automáticamente.',
  'no-disponible': 'El asistente no está disponible por ahora. Puedes seguir usando el proyecto. El intento puede haber consumido cuota; no se reenviará automáticamente.',
  limite: 'Las consultas están limitadas por cuota, frecuencia o espera de seguridad. Revisa el consumo y espera antes de enviar otra consulta.',
  solicitud: 'No se pudo obtener una respuesta. El intento puede haber consumido cuota; no se reenviará automáticamente.',
  validacion: 'No se pudo procesar la consulta. Revisa la pregunta (máximo 2000 unidades de texto). El intento puede haber consumido cuota; no se reenviará automáticamente.',
  permisos: 'El asistente está desactivado o no tienes permiso para consultarlo.',
  proyecto: 'El proyecto no está disponible o ya no tienes acceso.',
});
const text = (value: unknown): value is string => typeof value === 'string' && value.trim().length > 0;
const validContext = (c: ChatContext | null): c is ChatContext => !!c && text(c.usuarioId) && text(c.proyectoId)
  && Number.isSafeInteger(c.generation) && c.generation >= 0
  && Number.isSafeInteger(c.tokenVersion) && c.tokenVersion >= 0;
const same = (a: ChatContext | null, b: ChatContext | null) => !!a && !!b
  && a.usuarioId === b.usuarioId && a.proyectoId === b.proyectoId
  && a.generation === b.generation && a.tokenVersion === b.tokenVersion;
const copyContext = (c: ChatContext): ChatContext => Object.freeze({
  usuarioId: c.usuarioId, proyectoId: c.proyectoId, generation: c.generation, tokenVersion: c.tokenVersion,
});
const freeze = (s: ChatState): ChatState => Object.freeze(s);
export const initialChatState = (): ChatState => freeze({
  serial: BigInt(0), session: BigInt(0), context: null, pending: null, messages: Object.freeze([]),
});
const append = (s: ChatState, message: ChatMessage) => Object.freeze([...s.messages, Object.freeze(message)].slice(-50));

/** Ningún comando se ejecuta aquí; no reintentos ni contabilidad de cuota. */
export function reduceChatSession(state: ChatState, event: ChatEvent): ChatTransition {
  const result = (next: ChatState, resultado: ChatTransition['resultado'], command: ChatCommand | null = null): ChatTransition =>
    Object.freeze({ state: next, command, resultado });
  const clear = () => freeze({ ...state, context: null, pending: null, messages: Object.freeze([]) });
  switch (event.tipo) {
    case 'cerrar': case 'logout': case 'acceso-invalidado': return result(clear(), 'aplicado');
    case 'contexto':
      if (event.context !== null && !validContext(event.context)) return result(clear(), 'invalido');
      return same(state.context, event.context) ? result(state, 'ignorado') : result(clear(), 'aplicado');
    case 'abrir': {
      if (!validContext(event.context)) return result(clear(), 'invalido');
      // Cada apertura explícita crea una sesión nueva, incluso para el mismo proyecto.
      const serial = state.serial + BigInt(1);
      return result(freeze({ serial, session: serial, context: copyContext(event.context), pending: null, messages: Object.freeze([]) }), 'aplicado');
    }
    case 'preguntar': {
      if (!validContext(event.context) || !same(state.context, event.context)) return result(state, 'ignorado');
      if (!text(event.texto)) return result(state, 'invalido');
      if (state.pending) return result(state, 'ocupado');
      const serial = state.serial + BigInt(1);
      const token = Object.freeze({ session: state.session, operation: serial });
      const context = copyContext(event.context);
      const command: ChatCommand = Object.freeze({ tipo: 'consulta', context, token, payload: Object.freeze({ pregunta: event.texto }) });
      return result(freeze({ ...state, serial, pending: token, messages: append(state, { tipo: 'pregunta', texto: event.texto }) }), 'aplicado', command);
    }
    case 'respuesta': case 'error': {
      if (!validContext(event.context) || !same(state.context, event.context) || !state.pending || !event.token
        || event.token.session !== state.session || event.token.session !== state.pending.session
        || event.token.operation !== state.pending.operation) return result(state, 'ignorado');
      if (event.tipo === 'respuesta' && !text(event.texto)) return result(state, 'invalido');
      if (event.tipo === 'error' && !Object.hasOwn(errors, event.codigo)) return result(state, 'invalido');
      const message: ChatMessage = event.tipo === 'respuesta' ? { tipo: 'respuesta', texto: event.texto }
        : { tipo: 'error', codigo: event.codigo, texto: errors[event.codigo] };
      return result(freeze({ ...state, pending: null, messages: append(state, message) }), 'aplicado');
    }
  }
}
