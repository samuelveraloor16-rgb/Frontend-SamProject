import { useCallback, useState, useSyncExternalStore } from 'react';
import { Image, KeyboardAvoidingView, Platform, Pressable, Text, View } from 'react-native';
import { useQueryClient } from '@tanstack/react-query';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect, useIsFocused, useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useAuth } from '../auth/AuthContext';
import { useChatHost } from '../lib/ChatHostContext';
import { ChatAccessConfirmation } from '../lib/ChatAccessConfirmation';
import { initialChatState } from '../lib/ChatSessionReducer';
import { obtenerProyecto } from '../api/proyectos';
import { ChatComposer } from '../components/ChatComposer';
import type { RootStackParamList } from '../navigation/types';
import { colors } from '../theme/colors';

const empty = initialChatState();
const noSubscribe = () => () => {};
const emptySnapshot = () => empty;

/** Proyecto autorizado y turnos literales; el historial nunca forma parte del POST. */
export function ChatScreen() {
  const { proyectoId } = useRoute<RouteProp<RootStackParamList, 'Chat'>>().params;
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const focused = useIsFocused();
  const host = useChatHost();
  const queryClient = useQueryClient();
  const { capturarSesion, esSesionActual } = useAuth();
  const snapshot = useSyncExternalStore(host?.subscribe ?? noSubscribe, host?.getSnapshot ?? emptySnapshot);
  const [presentation, setPresentation] = useState<null | {
    owner: object; proyectoId: string; host: typeof host; session: bigint | null;
    nombre?: string; failed: boolean; denial?: string; close: () => void;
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
  const denyAccess = useCallback((status: 403 | 404) => {
    host?.notificarRevocacion();
    setPresentation(previous => previous?.host === host ? { ...previous, failed: true,
      denial: status === 403 ? 'El asistente está desactivado o no tienes permisos para consultarlo.'
        : 'Este proyecto no está disponible o ya no tienes acceso.' } : previous);
    void queryClient.invalidateQueries({ queryKey: ['espacio'] });
  }, [host, queryClient]);
  return <SafeAreaView style={{ flex: 1, backgroundColor: colors.background }}>
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
    <View style={{ flex: 1, maxWidth: 640, width: '100%', alignSelf: 'center' }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
        {['Volver', 'Cerrar'].map(label => <Pressable key={label} onPress={close}
          accessibilityRole="button" accessibilityLabel={label === 'Cerrar' ? 'Cerrar conversación' : label}
          style={{ minWidth: 48, minHeight: 48, padding: 12 }}>
          <Text style={{ color: colors.primary, fontSize: 16 }}>{label}</Text>
        </Pressable>)}
      </View>
      <View style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, gap: 8 }}>
        <Image source={require('../../assets/Logo.png')} accessible={false} resizeMode="contain" style={{ width: 36, height: 36 }} />
        <Text accessibilityRole="header" style={{ color: colors.primary, fontSize: 20, lineHeight: 28, fontWeight: '600' }}>Asistente</Text>
      </View>
      {visible ? <>
        <Text style={{ color: colors.text, fontSize: 16, lineHeight: 24, paddingHorizontal: 16 }}>{current.nombre}</Text>
        {snapshot.context && host && <ChatComposer key={String(snapshot.session)} host={host} context={snapshot.context}
          session={snapshot.session} onDenied={denyAccess}>
        {snapshot.messages.length === 0 && <Text style={{ color: colors.text, fontSize: 16, lineHeight: 24 }}>Escribe una pregunta sobre este proyecto. El asistente solo consulta información.</Text>}
        {snapshot.messages.map((message, index) => <View key={index} style={{ padding: 16, gap: 8,
          backgroundColor: message.tipo === 'pregunta' ? colors.secondary : colors.background,
          borderLeftWidth: message.tipo === 'pregunta' ? 0 : 3, borderLeftColor: colors.primary, borderRadius: 8 }}>
          <Text style={{ color: colors.text, fontWeight: '600' }}>{message.tipo === 'pregunta' ? 'Tú' : message.tipo === 'respuesta' ? 'Asistente' : 'Aviso'}</Text>
          <Text style={{ color: colors.text, fontSize: 16, lineHeight: 24 }}>{message.texto}</Text>
        </View>)}
        </ChatComposer>}
      </> : <Text accessibilityLiveRegion="polite" style={{ color: colors.text, fontSize: 16, lineHeight: 24 }}>
        {current?.failed ? current.denial ?? 'No se pudo verificar el acceso. Este proyecto no está disponible o no tienes acceso.'
          : current?.session !== null && current?.session !== undefined && !snapshot.context ? 'El acceso a esta sesión ya no está disponible.'
            : 'Esperando confirmación de acceso.'}
      </Text>}
    </View>
    </KeyboardAvoidingView>
  </SafeAreaView>;
}
