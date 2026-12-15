import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { ActivityIndicator, Modal, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useAuth } from '../auth/AuthContext';
import { AVISO_GROQ_VERSION, aceptarConsentimientoAsistente, obtenerConsentimientoAsistente, retirarConsentimientoAsistente } from '../api/asistente';
import { avisoGroq } from '../lib/avisoGroq';
import { conPlazoAsistente } from '../lib/ChatSubmission';
import type { VistaAsistenteUniversal } from '../api/asistenteUniversal.types';
import type { ChatUniversalSubmission } from '../lib/ChatSubmission';
import { colors } from '../theme/colors';

const text = { color: colors.text, fontSize: 16, lineHeight: 24 };
const button = { minHeight: 48, justifyContent: 'center' as const, paddingHorizontal: 12 };
const invalidateLifecycle = (value: { current: number }) => { value.current += 1; };

/** Compositor compartido; no calcula saldos ni construye historial para el servidor. */
export function ChatComposer({ controller, vista, children }: { controller: ChatUniversalSubmission; vista: VistaAsistenteUniversal; children?: ReactNode }) {
  const state = useSyncExternalStore(controller.subscribe, controller.getSnapshot, controller.getSnapshot);
  const [draft, setDraft] = useState('');
  const [confirmar, setConfirmar] = useState(false);
  const auth = useAuth();
  const renderSession = auth.capturarSesion();
  const alive = useRef(true);
  const lifecycle = useRef(0);
  const renderLifecycle = lifecycle.current;
  const locked = useRef(false);
  const [privacy, setPrivacy] = useState<'cerrado' | 'configuracion' | 'aviso' | 'retirar'>('cerrado');
  const privacyRef = useRef<'cerrado' | 'configuracion' | 'aviso' | 'retirar'>('cerrado');
  const openPrivacy = (value: typeof privacy) => { privacyRef.current = value; setPrivacy(value); };
  const [consent, setConsent] = useState<boolean | null>(null);
  const [privacyBusy, setPrivacyBusy] = useState(false);
  const [privacyMessage, setPrivacyMessage] = useState('');
  useEffect(() => { alive.current = true; return () => { alive.current = false; invalidateLifecycle(lifecycle); }; }, []);
  const refreshPrivacy = async (action?: 'aceptar' | 'retirar') => {
    const sello = auth.capturarSesion();
    if (!alive.current || lifecycle.current !== renderLifecycle || !sello || !auth.esSesionActual(sello) || locked.current
      || action === 'aceptar' && privacyRef.current !== 'aviso' || action === 'retirar' && privacyRef.current !== 'retirar') return;
    locked.current = true; setPrivacyBusy(true); setConsent(null); setPrivacyMessage('');
    let sent = true;
    try {
      if (action === 'aceptar') await conPlazoAsistente(aceptarConsentimientoAsistente, 10000);
      if (action === 'retirar') await conPlazoAsistente(retirarConsentimientoAsistente, 10000);
    } catch { sent = false; }
    try {
      if (!alive.current || lifecycle.current !== renderLifecycle || !auth.esSesionActual(sello)) return;
      const value = await conPlazoAsistente(obtenerConsentimientoAsistente, 10000);
      if (!alive.current || lifecycle.current !== renderLifecycle || !auth.esSesionActual(sello)) return;
      setConsent(value.aceptado);
      if (action) setPrivacyMessage(!sent ? 'El resultado de la acción no se confirmó. Revisa el estado antes de decidir otra acción.'
        : action === 'retirar' && !value.aceptado ? 'Consentimiento retirado. Las solicitudes ya despachadas no se revierten.'
          : action === 'aceptar' && value.aceptado ? 'Consentimiento aceptado.' : 'El estado no coincide con la acción. Revísalo antes de continuar.');
    } catch {
      if (alive.current && lifecycle.current === renderLifecycle && auth.esSesionActual(sello)) setPrivacyMessage('No se pudo verificar el consentimiento vigente. Revisa tu conexión.');
    } finally { locked.current = false; if (alive.current && lifecycle.current === renderLifecycle && auth.esSesionActual(sello)) setPrivacyBusy(false); }
  };
  const invalid = !draft.trim() || draft.length > 2000;
  const disabled = !state.preparado || state.enviando || state.pendiente || state.conflicto || invalid;
  return <View style={{ flex: 1 }}>
    <Text accessibilityLiveRegion="polite" style={{ ...text, paddingHorizontal: 16 }}>
      {state.consumo ? `Consultas: ${state.consumo.consumidas} de ${state.consumo.limite}. Saldo: ${state.consumo.saldo}. Zona: ${state.consumo.zona}. Fin de ventana: ${state.consumo.refillEn}.`
        : 'Consumo no disponible.'}
    </Text>
    <Pressable accessibilityRole="button" onPress={() => void controller.actualizarConsumo()} style={button}><Text style={{ ...text, color: colors.primary }}>Actualizar consumo</Text></Pressable>
    <Pressable accessibilityRole="button" accessibilityLabel="Configuración del asistente" onPress={() => { openPrivacy('configuracion'); void refreshPrivacy(); }} style={button}><Text style={{ ...text, color: colors.primary }}>Configuración</Text></Pressable>
    <ScrollView keyboardShouldPersistTaps="handled" style={{ flex: 1 }} contentContainerStyle={{ padding: 16, gap: 16 }}>{children}</ScrollView>
    {!!state.aviso && <Text accessibilityLiveRegion="polite" style={{ ...text, paddingHorizontal: 16 }}>{state.aviso}</Text>}
    {!state.preparado && !state.limpieza && <Pressable accessibilityRole="button" onPress={() => void controller.iniciar()} style={button}><Text style={{ ...text, color: colors.primary }}>Comprobar almacenamiento e historial</Text></Pressable>}
    {state.limpieza && <View style={{ paddingHorizontal: 16 }}>
      <Text style={text}>Se retirará solo la referencia local. Una consulta incierta de otra cuenta no se borra.</Text>
      {!confirmar ? <Pressable accessibilityRole="button" onPress={() => setConfirmar(true)} style={button}><Text style={{ ...text, color: colors.primary }}>Retirar referencia</Text></Pressable>
        : <View><Text style={text}>¿Confirmas retirar esta referencia?</Text>
          <Pressable accessibilityRole="button" onPress={() => { setConfirmar(false); void controller.limpiarReferencia(); }} style={button}><Text style={{ ...text, color: colors.primary }}>Confirmar retiro</Text></Pressable>
          <Pressable accessibilityRole="button" onPress={() => setConfirmar(false)} style={button}><Text style={text}>Cancelar</Text></Pressable></View>}
    </View>}
    {state.conflicto && <View>
      <Pressable accessibilityRole="button" onPress={() => void controller.recuperarHistorial()} style={button}><Text style={{ ...text, color: colors.primary }}>Consultar historial</Text></Pressable>
      <Pressable accessibilityRole="button" onPress={() => void controller.confirmarResincronizacion()} style={button}><Text style={{ ...text, color: colors.primary }}>Confirmar resincronización</Text></Pressable>
    </View>}
    {state.orientacionPendiente ? <Pressable accessibilityRole="button" onPress={() => void controller.reconocerOrientacion()} style={button}><Text style={{ ...text, color: colors.primary }}>He leído la orientación</Text></Pressable>
      : state.pendiente && !state.conflicto && state.preparado ? <Pressable accessibilityRole="button" disabled={state.enviando} onPress={() => void controller.reintentar()} style={button}><Text style={{ ...text, color: colors.primary }}>Reintentar la misma consulta</Text></Pressable> : null}
    <View style={{ padding: 16, gap: 8, borderTopWidth: 1, borderTopColor: colors.secondary }}>
      <TextInput accessibilityLabel="Pregunta al asistente" multiline editable={!state.enviando && state.preparado && !state.pendiente}
        value={draft} onChangeText={setDraft} placeholder="Escribe una pregunta…" placeholderTextColor={colors.text}
        style={{ ...text, minHeight: 48, maxHeight: 120, padding: 12, borderColor: colors.primary, borderWidth: 1, borderRadius: 8, textAlignVertical: 'top' }} />
      {draft.length > 2000 && <Text accessibilityLiveRegion="polite" style={text}>La pregunta supera el límite de texto.</Text>}
      <Pressable accessibilityRole="button" accessibilityLabel="Enviar consulta" accessibilityState={{ disabled, busy: state.enviando }} disabled={disabled}
        onPress={() => { if (!alive.current || lifecycle.current !== renderLifecycle || !renderSession || !auth.esSesionActual(renderSession) || disabled) return;
          void controller.preguntar(draft, vista).then(sent => { if (sent && alive.current && lifecycle.current === renderLifecycle && auth.esSesionActual(renderSession)) setDraft(''); }); }}
        style={{ ...button, backgroundColor: disabled ? colors.secondary : colors.primary, borderRadius: 8 }}>
        <Text style={{ ...text, textAlign: 'center', color: disabled ? colors.text : colors.background }}>{state.enviando ? 'Consultando…' : 'Enviar'}</Text>
      </Pressable>
      {state.enviando && <ActivityIndicator color={colors.primary} accessibilityLabel="Consulta en proceso" />}
    </View>
    <Modal visible={privacy === 'configuracion'} animationType="none" onRequestClose={() => openPrivacy('cerrado')}>
      <SafeAreaView style={{ flex: 1, backgroundColor: colors.background }}><ScrollView contentContainerStyle={{ padding: 16, gap: 12 }}>
        <Pressable accessibilityRole="button" accessibilityLabel="Cerrar configuración" onPress={() => openPrivacy('cerrado')} style={button}><Text style={{ ...text, color: colors.primary }}>Cerrar</Text></Pressable>
        <Text accessibilityRole="header" style={{ ...text, fontSize: 20, fontWeight: '600' }}>Configuración del asistente</Text>
        <Text style={text}>Las consultas locales no requieren consentimiento para un proveedor externo. La cuota actual es de hasta 10 consultas por ventana diaria, según la zona y la ventana fijadas por el servidor.</Text>
        <Text style={text}>El aviso siguiente corresponde al proveedor remoto y conserva su versión histórica. Su referencia a la cuota por día UTC es histórica; para la cuota actual consulta la zona y el fin de ventana mostrados en el chat.</Text>
        <Text accessibilityRole="header" style={{ ...text, fontWeight: '600' }}>Privacidad del asistente</Text>
        <Text style={text}>{consent === null ? 'No se ha verificado el consentimiento vigente.' : consent ? 'Consentimiento vigente aceptado.' : 'Consentimiento vigente no aceptado.'}</Text>
        {!!privacyMessage && <Text accessibilityLiveRegion="polite" style={text}>{privacyMessage}</Text>}
        <Pressable accessibilityRole="button" disabled={privacyBusy} onPress={() => openPrivacy('aviso')} style={button}><Text style={{ ...text, color: colors.primary }}>Leer aviso de privacidad</Text></Pressable>
        <Pressable accessibilityRole="button" disabled={privacyBusy} onPress={() => void refreshPrivacy()} style={button}><Text style={{ ...text, color: colors.primary }}>Consultar estado del consentimiento</Text></Pressable>
        <Pressable accessibilityRole="button" disabled={privacyBusy} onPress={() => openPrivacy('retirar')} style={button}><Text style={{ ...text, color: colors.primary }}>Retirar consentimiento</Text></Pressable>
      </ScrollView></SafeAreaView>
    </Modal>
    <Modal visible={privacy === 'aviso'} animationType="none" onRequestClose={() => openPrivacy('configuracion')}>
      <SafeAreaView style={{ flex: 1, backgroundColor: colors.background }}><ScrollView contentContainerStyle={{ padding: 16, gap: 16 }}>
        <Text accessibilityRole="header" style={{ ...text, fontSize: 20, fontWeight: '600' }}>Aviso remoto histórico de GroqCloud</Text>
        <Text style={text}>Contenido conservado de la versión aceptada o disponible. La cuota actual del asistente local se determina por la ventana y zona indicadas por el servidor, no por la referencia histórica a UTC de este aviso.</Text>
        <Text style={text}>Aviso {AVISO_GROQ_VERSION}.</Text>{avisoGroq.map((paragraph, index) => <Text key={index} style={text}>{paragraph}</Text>)}
        <Pressable accessibilityRole="button" onPress={() => openPrivacy('configuracion')} style={button}><Text style={text}>Cerrar aviso</Text></Pressable>
        {consent !== true && <Pressable accessibilityRole="button" disabled={privacyBusy} onPress={() => { void refreshPrivacy('aceptar').then(() => { if (alive.current && lifecycle.current === renderLifecycle && privacyRef.current === 'aviso') openPrivacy('configuracion'); }); }} style={button}><Text style={{ ...text, color: colors.primary }}>Aceptar aviso</Text></Pressable>}
      </ScrollView></SafeAreaView>
    </Modal>
    <Modal visible={privacy === 'retirar'} animationType="none" onRequestClose={() => openPrivacy('configuracion')}>
      <SafeAreaView style={{ flex: 1, backgroundColor: colors.background }}><View style={{ padding: 16, gap: 16 }}>
        <Text accessibilityRole="header" style={{ ...text, fontWeight: '600' }}>Retirar consentimiento</Text>
        <Text style={text}>La retirada impide despachos posteriores al proveedor. Las consultas locales no requieren esta aceptación. Las solicitudes ya despachadas no se cancelan ni revierten.</Text>
        <Pressable accessibilityRole="button" onPress={() => openPrivacy('configuracion')} style={button}><Text style={text}>Cancelar</Text></Pressable>
        <Pressable accessibilityRole="button" disabled={privacyBusy} onPress={() => { void refreshPrivacy('retirar').then(() => { if (alive.current && lifecycle.current === renderLifecycle && privacyRef.current === 'retirar') openPrivacy('configuracion'); }); }} style={button}><Text style={{ ...text, color: colors.primary }}>Confirmar retirada</Text></Pressable>
      </View></SafeAreaView>
    </Modal>
  </View>;
}
