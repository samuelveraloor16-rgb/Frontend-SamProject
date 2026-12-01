import { useCallback, useState, useSyncExternalStore } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect, useIsFocused, useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useAuth } from '../auth/AuthContext';
import { useChatHost } from '../lib/ChatHostContext';
import { ChatAccessConfirmation } from '../lib/ChatAccessConfirmation';
import { initialChatState } from '../lib/ChatSessionReducer';
import { obtenerProyecto } from '../api/proyectos';
import { ChatDisabledComposer } from '../components/ChatDisabledComposer';
import type { RootStackParamList } from '../navigation/types';
import { colors } from '../theme/colors';

const empty = initialChatState();
const noSubscribe = () => () => {};
const emptySnapshot = () => empty;

/** Ruta voluntaria: no preguntas, transporte IA ni copia local del historial. */
export function ChatScreen() {
  const { proyectoId } = useRoute<RouteProp<RootStackParamList, 'Chat'>>().params;
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const focused = useIsFocused();
  const host = useChatHost();
  const { capturarSesion, esSesionActual } = useAuth();
  const snapshot = useSyncExternalStore(host?.subscribe ?? noSubscribe, host?.getSnapshot ?? emptySnapshot);
  const [presentation, setPresentation] = useState<null | {
    owner: object; proyectoId: string; host: typeof host; session: bigint | null;
    nombre?: string; failed: boolean; close: () => void;
  }>(null);
  useFocusEffect(useCallback(() => {
    if (!host) return;
    const owner = {};
    const sello = capturarSesion();
    const ticket = host.abrirChat(proyectoId);
    const confirmation = new ChatAccessConfirmation(host, { capturarSesion, esSesionActual });
    let active = true;
    let confirmedSession: bigint | null = null;
    let unsubscribe = () => {};
    const close = () => {
      if (!active) return;
      active = false;
      unsubscribe();
      // Dispose scoped por identidad de ticket; nunca dispose/cerrar global del host.
      confirmation.dispose();
      if (ticket && sello) host.invalidarTicket(ticket, sello);
      setPresentation(previous => previous?.owner === owner ? null : previous);
    };
    unsubscribe = host.subscribe(() => {
      if (!active || confirmedSession === null) return;
      const state = host.getSnapshot();
      if (!state.context || state.context.proyectoId !== proyectoId || state.session !== confirmedSession
        || !esSesionActual(state.context)) {
        // Notificación síncrona del Host real: retirar también metadatos locales.
        setPresentation(previous => previous?.owner === owner
          ? { ...previous, nombre: undefined, session: null, failed: true } : previous);
      }
    });
    setPresentation({ owner, proyectoId, host, session: null, failed: false, close });
    if (ticket && sello) void confirmation.confirmar(ticket, sello).then(async confirmed => {
      if (!active || !esSesionActual(sello)) return;
      if (!confirmed) {
        setPresentation(previous => previous?.owner === owner ? { ...previous, failed: true } : previous);
        return;
      }
      const session = host.getSnapshot().session;
      confirmedSession = session;
      setPresentation(previous => previous?.owner === owner ? { ...previous, session } : previous);
      // Nombre solo desde una lectura nueva, después de confirmar ambos GET.
      try {
        const project = await obtenerProyecto(proyectoId);
        const current = host.getSnapshot();
        if (!active || !esSesionActual(sello) || !current.context
          || current.context.proyectoId !== proyectoId || current.session !== session) return;
        if (project.id !== proyectoId || !project.nombre?.trim()) throw new Error('Contexto no verificable');
        setPresentation(previous => previous?.owner === owner
          ? { ...previous, session, nombre: project.nombre } : previous);
      } catch {
        if (!active) return;
        confirmation.revocar(ticket, sello);
        setPresentation(previous => previous?.owner === owner ? { ...previous, failed: true } : previous);
      }
    });
    else setPresentation({ owner, proyectoId, host, session: null, failed: true, close });
    return close;
  }, [host, proyectoId, capturarSesion, esSesionActual]));
  const current = focused && presentation?.host === host && presentation.proyectoId === proyectoId ? presentation : null;
  const visible = !!current?.nombre && current.session === snapshot.session
    && snapshot.context?.proyectoId === proyectoId && esSesionActual(snapshot.context);
  const close = () => { current?.close(); navigation.goBack(); };
  return <SafeAreaView style={{ flex: 1, backgroundColor: colors.background }}>
    <ScrollView contentContainerStyle={{ flexGrow: 1, padding: 16, gap: 16, maxWidth: 640, width: '100%', alignSelf: 'center' }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
        {['Volver', 'Cerrar'].map(label => <Pressable key={label} onPress={close}
          accessibilityRole="button" accessibilityLabel={label === 'Cerrar' ? 'Cerrar conversación' : label}
          style={{ minWidth: 48, minHeight: 48, padding: 12 }}>
          <Text style={{ color: colors.primary, fontSize: 16 }}>{label}</Text>
        </Pressable>)}
      </View>
      <Text accessibilityRole="header" style={{ color: colors.primary, fontSize: 20, lineHeight: 28, fontWeight: '600' }}>Asistente</Text>
      {visible ? <>
        <Text style={{ color: colors.text, fontSize: 16, lineHeight: 24 }}>{current.nombre}</Text>
        <Text style={{ color: colors.text }}>Solo consulta</Text>
        <Text accessibilityRole="header" style={{ color: colors.text, fontWeight: '600' }}>Historial de esta sesión</Text>
        <Text style={{ color: colors.text }}>Se pierde al cerrar. No se envía como contexto.</Text>
        {snapshot.messages.length === 0 && <Text style={{ color: colors.text }}>Aún no hay mensajes en esta sesión.</Text>}
        {snapshot.messages.map((message, index) => <View key={index} style={{ padding: 16, gap: 8,
          backgroundColor: message.tipo === 'pregunta' ? colors.secondary : colors.background,
          borderLeftWidth: message.tipo === 'pregunta' ? 0 : 3, borderLeftColor: colors.primary, borderRadius: 8 }}>
          <Text style={{ color: colors.text, fontWeight: '600' }}>{message.tipo === 'pregunta' ? 'Tú' : message.tipo === 'respuesta' ? 'Asistente' : 'Aviso'}</Text>
          <Text style={{ color: colors.text, fontSize: 16, lineHeight: 24 }}>{message.texto}</Text>
        </View>)}
        <ChatDisabledComposer />
      </> : <Text accessibilityLiveRegion="polite" style={{ color: colors.text, fontSize: 16, lineHeight: 24 }}>
        {current?.failed ? 'No se pudo verificar el acceso. Este proyecto no está disponible o no tienes acceso.'
          : current?.session !== null && current?.session !== undefined && !snapshot.context ? 'El acceso a esta sesión ya no está disponible.'
            : 'Esperando confirmación de acceso.'}
      </Text>}
    </ScrollView>
  </SafeAreaView>;
}
