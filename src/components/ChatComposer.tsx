import { useEffect, useMemo, useState, useSyncExternalStore, type ReactNode } from 'react';
import { ActivityIndicator, AppState, Modal, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '../auth/AuthContext';
import { AVISO_GROQ_VERSION, aceptarConsentimientoAsistente, consultarAsistenteGroq, obtenerConsentimientoAsistente, obtenerConsumoAsistente, retirarConsentimientoAsistente } from '../api/asistente';
import { ChatSubmission, conPlazoAsistente, type SubmissionState } from '../lib/ChatSubmission';
import { avisoGroq } from '../lib/avisoGroq';
import type { ChatHost } from '../lib/ChatHost';
import type { ChatContext } from '../lib/ChatSessionReducer';
import { colors } from '../theme/colors';

const textStyle = { color: colors.text, fontSize: 16, lineHeight: 24 };
const buttonStyle = { minHeight: 48, padding: 12, borderRadius: 8, justifyContent: 'center' as const };
const idle: SubmissionState = { phase: 'idle', completed: 0, waitSeconds: null, consent: null, message: '' };
const noSubscribe = () => () => {};
const idleSnapshot = () => idle;
const motivosRemotos: Readonly<Record<string, string>> = {
  CONSULTAS_DIARIAS: 'Límite diario de consultas alcanzado.',
  TOKENS_USUARIO: 'Presupuesto de tokens de tu cuenta insuficiente para una admisión inicial.',
  TOKENS_GLOBAL: 'Presupuesto compartido insuficiente para una admisión inicial.',
  EGRESO_DESACTIVADO: 'El envío al proveedor está deshabilitado.',
  CONCURRENCIA: 'Hay una restricción de consultas simultáneas al proveedor.',
  CUARENTENA: 'Hay una espera de seguridad para consultas al proveedor.',
  RETRY_AFTER_REMOTO: 'Hay una espera indicada para el proveedor.',
  RESTRICCION_REMOTA_SIN_PLAZO: 'Hay una restricción al proveedor sin plazo verificable.',
  CUARENTENA_O_RETRY_AFTER: 'Hay una espera de seguridad o restricción del proveedor.',
  RPM: 'Se alcanzó un límite temporal de solicitudes al proveedor.',
  RPD: 'Se alcanzó un límite diario de solicitudes al proveedor.',
  TPM: 'Se alcanzó un límite temporal de tokens del proveedor.',
  TPD: 'Se alcanzó un límite diario de tokens del proveedor.',
  ESTADO_ADMISION_NO_VERIFICABLE: 'No se pudo verificar la admisión al proveedor.',
};

/** Se monta solo con proyecto autorizado; key=sesión local, sin borrador ni aviso heredados. */
export function ChatComposer({ host, context, session, onDenied, children }: {
  host: ChatHost; context: ChatContext; session: bigint; onDenied: (status: 403 | 404) => void;
  children?: ReactNode;
}) {
  const { esSesionActual } = useAuth();
  const queryClient = useQueryClient();
  const [draft, setDraft] = useState('');
  const [settingsOpen, setSettingsOpen] = useState(false);
  const options = useMemo(() => {
    const authenticated = () => esSesionActual(context);
    const queryKey = ['asistente-consumo', context.usuarioId, context.generation, context.tokenVersion, context.proyectoId, String(session)];
    const queryFn = async () => {
      if (!authenticated()) throw new Error('Sesión no vigente.');
      const value = await conPlazoAsistente(obtenerConsumoAsistente, 10000);
      if (!authenticated()) throw new Error('Sesión no vigente.');
      return value;
    };
    return { queryKey, queryFn, retry: false as const, staleTime: 0, gcTime: 0 };
  }, [context, session, esSesionActual]);
  const [store] = useState(() => {
    let current: ChatSubmission | null = null;
    const listeners = new Set<() => void>();
    return {
      getSnapshot: () => current,
      subscribe: (fn: () => void) => { listeners.add(fn); return () => { listeners.delete(fn); }; },
      mount: (mounted: ChatSubmission) => {
        current = mounted; listeners.forEach(fn => fn());
        return () => { mounted.dispose(); if (current === mounted) { current = null; listeners.forEach(fn => fn()); } };
      },
    };
  });
  const submission = useSyncExternalStore(store.subscribe, store.getSnapshot);
  const state = useSyncExternalStore(submission?.subscribe ?? noSubscribe, submission?.getSnapshot ?? idleSnapshot);
  const consumption = useQuery({ ...options, refetchOnMount: 'always' });
  useEffect(() => {
    const authenticated = () => esSesionActual(context);
    const current = () => authenticated() && host.getSnapshot().session === session
      && host.getSnapshot().context?.proyectoId === context.proyectoId;
    const mounted = new ChatSubmission({ host, current, authenticated,
      send: (project, body) => conPlazoAsistente(signal => consultarAsistenteGroq(project, body, signal), 20000),
      getConsent: () => conPlazoAsistente(obtenerConsentimientoAsistente, 10000),
      accept: () => conPlazoAsistente(aceptarConsentimientoAsistente, 10000),
      withdraw: () => conPlazoAsistente(retirarConsentimientoAsistente, 10000),
      refresh: async () => {
        await queryClient.cancelQueries({ queryKey: options.queryKey, exact: true });
        return queryClient.fetchQuery(options);
      }, denied: onDenied, received: () => setDraft('') });
    const unmount = store.mount(mounted);
    void mounted.refrescarConsentimiento();
    const sub = AppState.addEventListener('change', status => {
      if (status === 'active' && current()) { void queryClient.fetchQuery(options).catch(() => {}); void mounted.refrescarConsentimiento(); }
    });
    return () => { sub.remove(); unmount(); };
  }, [host, context, session, esSesionActual, options, queryClient, onDenied, store]);
  const value = consumption.data;
  const busy = !submission || state.phase !== 'idle';
  // Este snapshot solo describe el proveedor; las consultas directas no dependen de él.
  const remoteUnavailable = !!value && (!value.proveedorActivo || !value.invocacionDisponible);
  const disponibilidad = consumption.isError ? undefined : value?.disponibilidad;
  const cuotaAgotada = disponibilidad?.local.admisiblePorCuota === false;
  const invalid = !draft.trim() || draft.length > 2000;
  return <View style={{ flex: 1 }}>
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16 }}>
      <Text accessibilityLiveRegion="polite" style={{ color: colors.text, flex: 1 }}>
        {consumption.isError ? 'No se pudo actualizar el consumo.' : value ? `Consultas de hoy: ${value.consultas.consumidas} / ${value.consultas.limite}` : 'Consumo no disponible'}
      </Text>
      <Pressable accessibilityRole="button" accessibilityLabel="Configuración del asistente" onPress={() => setSettingsOpen(true)} style={buttonStyle}>
        <Text style={{ color: colors.primary, fontWeight: '600' }}>Configuración</Text>
      </Pressable>
    </View>
    <ScrollView keyboardShouldPersistTaps="handled" style={{ flex: 1 }} contentContainerStyle={{ padding: 16, gap: 16 }}>
      {children}
    </ScrollView>
    {!!state.message && <Text accessibilityLiveRegion="polite" style={{ ...textStyle, paddingHorizontal: 16 }}>{state.message}</Text>}
    {cuotaAgotada ? <Text accessibilityLiveRegion="polite" style={{ ...textStyle, paddingHorizontal: 16 }}>La última lectura indica que se alcanzó el límite diario de consultas. Actualiza el consumo en Configuración para comprobarlo de nuevo.</Text>
      : remoteUnavailable && <Text accessibilityLiveRegion="polite" style={{ ...textStyle, paddingHorizontal: 16 }}>Algunas consultas pueden no estar disponibles por ahora. Puedes intentar una pregunta; cada intento admitido puede consumir cuota.</Text>}
    {state.waitSeconds !== null && <Text style={{ ...textStyle, paddingHorizontal: 16 }}>Espera indicada por el servidor: {state.waitSeconds} segundos desde la última comprobación. Su alcance puede ser remoto o compartido. No se reenviará automáticamente.</Text>}
    <View style={{ paddingHorizontal: 16, paddingTop: 8, paddingBottom: 8, gap: 8, borderTopWidth: 1, borderTopColor: colors.secondary, backgroundColor: colors.background }}>
      <TextInput accessibilityLabel="Consulta sobre este proyecto" multiline editable={!busy} value={draft}
        onChangeText={setDraft} placeholder="Escribe una pregunta sobre este proyecto…" placeholderTextColor={colors.text}
        style={{ ...textStyle, minHeight: 48, maxHeight: 120, padding: 12, borderColor: colors.primary, borderWidth: 1, borderRadius: 8, textAlignVertical: 'top' }} />
      {draft.length > 2000 && <Text accessibilityLiveRegion="polite" style={textStyle}>La consulta supera el límite de texto.</Text>}
      <Pressable accessibilityRole="button" accessibilityLabel="Enviar consulta" disabled={busy || invalid || cuotaAgotada}
        accessibilityState={{ disabled: busy || invalid || cuotaAgotada, busy: state.phase === 'enviando' }}
        onPress={() => { if (!cuotaAgotada) void submission?.abrirAviso(draft); }}
        style={{ ...buttonStyle, backgroundColor: busy || invalid || cuotaAgotada ? colors.secondary : colors.primary }}>
        <Text style={{ ...textStyle, textAlign: 'center', color: busy || invalid || cuotaAgotada ? colors.text : colors.background }}>{state.phase === 'enviando' ? 'Consultando…' : 'Enviar'}</Text>
      </Pressable>
      {state.phase === 'verificando' && <Text accessibilityLiveRegion="polite" style={textStyle}>Verificando consentimiento…</Text>}
      {state.phase === 'enviando' && <ActivityIndicator color={colors.primary} accessibilityLabel="Consulta en proceso" />}
      {state.completed > 0 && state.phase === 'idle' && <Text accessibilityLiveRegion="polite" style={textStyle}>Respuesta disponible en el historial.</Text>}
    </View>
    <Modal visible={settingsOpen} animationType="none" onRequestClose={() => setSettingsOpen(false)}>
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.background }}>
    <ScrollView contentContainerStyle={{ padding: 16, gap: 12 }}>
    <Pressable accessibilityRole="button" accessibilityLabel="Cerrar configuración" onPress={() => setSettingsOpen(false)} style={buttonStyle}><Text style={{ ...textStyle, color: colors.primary }}>Cerrar</Text></Pressable>
    <Text accessibilityRole="header" style={{ ...textStyle, fontSize: 20, fontWeight: '600' }}>Configuración del asistente</Text>
    <Text accessibilityRole="header" style={{ ...textStyle, fontWeight: '600' }}>Consumo de tu cuenta</Text>
    {value && <>
      <Text style={textStyle}>Consultas de hoy: {value.consultas.consumidas} / {value.consultas.limite} (día UTC {value.diaUTC}).</Text>
      {disponibilidad && <>
        <Text style={textStyle}>Saldo de consultas directas según la última lectura: {disponibilidad.local.saldoConsultas}. Solo informa cuota, no garantiza autorización ni respuesta.</Text>
        {!disponibilidad.remota.admisible && disponibilidad.remota.motivos.map((motivo, index) =>
          <Text key={index} style={textStyle}>{Object.hasOwn(motivosRemotos, motivo) ? motivosRemotos[motivo] : 'Existe una restricción de admisión al proveedor cuyo motivo no se reconoce.'}</Text>)}
        <Text style={textStyle}>Estos datos describen la última lectura, no explican necesariamente un intento anterior ni garantizan la disponibilidad actual.</Text>
      </>}
      <Text style={textStyle}>{value.version === 'groq-por-llamada-v2' ? 'Saldo para admisiones iniciales' : 'Saldo presupuestario de consultas'}: {value.consultas.saldoEfectivo}. No garantiza completar consultas ni disponibilidad del proveedor.</Text>
      <Text style={textStyle}>Tokens propios cargados o reservados: {value.tokens.cargadosOReservados}. Uso real confirmado: {value.tokens.realesConfirmados}.</Text>
      {value.tokens.incertidumbre && <Text style={textStyle}>Hay consumo pendiente o incierto. La reserva puede seguir retenida; no hay un total real confirmado.</Text>}
      <Text style={textStyle}>{!value.proveedorActivo ? 'El envío al proveedor está deshabilitado.'
        : value.invocacionDisponible ? 'La última lectura permite una admisión inicial local; no comprueba la salud de Groq.'
          : 'La última lectura no permite una admisión al proveedor. No indica la causa; las consultas directas pueden seguir disponibles.'}</Text>
      <Text style={textStyle}>Renovación diaria informada por el servidor: {value.refillEn}. No elimina otras esperas.</Text>
    </>}
    {consumption.isFetching && <Text accessibilityLiveRegion="polite" style={textStyle}>Actualizando consumo…</Text>}
    {consumption.isError && <Text accessibilityLiveRegion="polite" style={textStyle}>No se pudo actualizar el consumo. {value ? 'La última lectura puede estar desactualizada.' : 'El consumo no está disponible.'} Tu historial se conserva mientras esta conversación siga abierta.</Text>}
    <Pressable accessibilityRole="button" accessibilityLabel="Actualizar consumo" onPress={() => { void consumption.refetch(); }} style={buttonStyle}>
      <Text style={{ ...textStyle, color: colors.primary }}>Actualizar consumo</Text>
    </Pressable>
    <Text style={textStyle}>El máximo diario no garantiza completar todas las consultas. Cada intento admitido puede consumir cuota aunque falle. No hay reenvíos automáticos.</Text>
    <Text accessibilityRole="header" style={{ ...textStyle, fontWeight: '600' }}>Privacidad del asistente</Text>
    <Text style={textStyle}>{state.consent === null ? 'No se ha verificado el consentimiento vigente.' : state.consent ? 'Consentimiento vigente aceptado.' : 'Consentimiento vigente no aceptado.'}</Text>
    {!!state.message && <Text accessibilityLiveRegion="polite" style={textStyle}>{state.message}</Text>}
    <Pressable accessibilityRole="button" disabled={busy} onPress={() => { setSettingsOpen(false); submission?.leerAviso(); }} style={buttonStyle}><Text style={{ ...textStyle, color: colors.primary }}>Leer aviso de privacidad</Text></Pressable>
    <Pressable accessibilityRole="button" disabled={busy} onPress={() => { void submission?.refrescarConsentimiento(); }} style={buttonStyle}><Text style={{ ...textStyle, color: colors.primary }}>Consultar estado del consentimiento</Text></Pressable>
    <Pressable accessibilityRole="button" disabled={busy} onPress={() => { setSettingsOpen(false); submission?.abrirRetiro(); }} style={buttonStyle}><Text style={{ ...textStyle, color: colors.primary }}>Retirar consentimiento</Text></Pressable>
    <Text style={textStyle}>Haz preguntas autocontenidas sobre este proyecto. El historial no se envía al servidor. Hasta 2000 unidades de texto; algunos símbolos cuentan como dos.</Text>
    <Text style={textStyle}>La conversación se conserva solo en esta sesión y se borra al salir. Máximo 50 mensajes.</Text>
    </ScrollView></SafeAreaView></Modal>
    <Modal visible={state.phase === 'aviso' || state.phase === 'lectura'} animationType="none" onRequestClose={() => { submission?.noAceptar(); }}>
      <SafeAreaView style={{ flex: 1, backgroundColor: colors.background }}>
        <ScrollView contentContainerStyle={{ padding: 16, gap: 16, maxWidth: 640, width: '100%', alignSelf: 'center' }}>
          <Text accessibilityRole="header" style={{ ...textStyle, fontSize: 20, lineHeight: 28, fontWeight: '600' }}>Antes de enviar a GroqCloud</Text>
          <Text style={textStyle}>Aviso {AVISO_GROQ_VERSION}.</Text>
          {avisoGroq.map((paragraph, index) => <Text key={index} style={textStyle}>{paragraph}</Text>)}
          <Pressable accessibilityRole="button" onPress={() => submission?.noAceptar()} style={{ ...buttonStyle, borderWidth: 1, borderColor: colors.primary }}>
            <Text style={{ ...textStyle, textAlign: 'center' }}>{state.phase === 'lectura' ? 'Cerrar aviso' : 'No aceptar'}</Text>
          </Pressable>
          {state.phase === 'aviso' && <Pressable accessibilityRole="button" onPress={() => { void submission?.aceptarYEnviar(); }} style={{ ...buttonStyle, backgroundColor: colors.primary }}>
            <Text style={{ ...textStyle, color: colors.background, textAlign: 'center' }}>Aceptar y enviar</Text>
          </Pressable>}
        </ScrollView>
      </SafeAreaView>
    </Modal>
    <Modal visible={state.phase === 'retirar'} animationType="none" onRequestClose={() => { submission?.noAceptar(); }}>
      <SafeAreaView style={{ flex: 1, backgroundColor: colors.background }}><View style={{ padding: 16, gap: 16 }}>
        <Text accessibilityRole="header" style={{ ...textStyle, fontWeight: '600' }}>Retirar consentimiento</Text>
        <Text style={textStyle}>La retirada impide despachos posteriores. Las solicitudes ya despachadas no se cancelan ni revierten.</Text>
        <Pressable accessibilityRole="button" onPress={() => submission?.noAceptar()} style={buttonStyle}><Text style={textStyle}>Cancelar</Text></Pressable>
        <Pressable accessibilityRole="button" onPress={() => { void submission?.confirmarRetiro(); }} style={{ ...buttonStyle, backgroundColor: colors.primary }}><Text style={{ ...textStyle, color: colors.background }}>Confirmar retirada</Text></Pressable>
      </View></SafeAreaView>
    </Modal>
  </View>;
}
