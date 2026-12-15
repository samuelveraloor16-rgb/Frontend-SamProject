import { useCallback, useState, useSyncExternalStore } from 'react';
import { AppState, Image, KeyboardAvoidingView, Platform, Pressable, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect, useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useAuth } from '../auth/AuthContext';
import { useUniversalChat } from '../lib/ChatHostContext';
import { ChatComposer } from '../components/ChatComposer';
import type { RootStackParamList } from '../navigation/types';
import { colors } from '../theme/colors';

/** Una conversación por sesión; el alcance mostrado viene de cada respuesta autorizada. */
export function ChatScreen() {
  const { vista } = useRoute<RouteProp<RootStackParamList, 'Chat'>>().params;
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const shared = useUniversalChat();
  const { esSesionActual } = useAuth();
  return <SafeAreaView style={{ flex: 1, backgroundColor: colors.background }}>
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
      <View style={{ flex: 1, width: '100%', maxWidth: 640, alignSelf: 'center' }}>
        <Pressable accessibilityRole="button" accessibilityLabel="Volver" onPress={() => navigation.goBack()} style={{ minHeight: 48, padding: 12 }}>
          <Text style={{ color: colors.primary, fontSize: 16 }}>Volver</Text>
        </Pressable>
        <View style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, gap: 8 }}>
          <Image source={require('../../assets/Logo.png')} accessible={false} resizeMode="contain" style={{ width: 36, height: 36 }} />
          <Text accessibilityRole="header" style={{ color: colors.primary, fontSize: 20, fontWeight: '600' }}>Asistente</Text>
        </View>
        {shared && esSesionActual(shared.sello) ? <ChatContent key={`${shared.sello.usuarioId}:${shared.sello.generation}`} controller={shared.controller} vista={vista} />
          : <Text accessibilityLiveRegion="polite" style={{ color: colors.text, padding: 16 }}>Comprobando sesión.</Text>}
      </View>
    </KeyboardAvoidingView>
  </SafeAreaView>;
}

function ChatContent({ controller, vista }: { controller: NonNullable<ReturnType<typeof useUniversalChat>>['controller']; vista: RootStackParamList['Chat']['vista'] }) {
  const state = useSyncExternalStore(controller.subscribe, controller.getSnapshot, controller.getSnapshot);
  const [visible, setVisible] = useState(false);
  useFocusEffect(useCallback(() => {
    let current = true;
    setVisible(false);
    void controller.actualizarConsumo();
    let previous = AppState.currentState;
    const subscription = AppState.addEventListener('change', next => {
      if (current && next === 'active' && previous !== 'active') void controller.actualizarConsumo();
      previous = next;
    });
    if (!controller.getSnapshot().enviando) void controller.iniciar().then(checked => { if (current) setVisible(checked); });
    return () => { current = false; subscription.remove(); setVisible(false); };
  }, [controller]));
  if (!visible) return <View><Text accessibilityLiveRegion="polite" style={{ color: colors.text, padding: 16 }}>
    {state.enviando ? 'Hay una consulta en curso. Comprueba el historial cuando termine.' : 'Comprueba el historial y acceso antes de continuar.'}
  </Text><Pressable accessibilityRole="button" disabled={state.enviando} onPress={() => void controller.iniciar().then(setVisible)} style={{ minHeight: 48, padding: 16 }}><Text style={{ color: colors.primary }}>Comprobar historial</Text></Pressable></View>;
  return <ChatComposer controller={controller} vista={vista}>
    {state.mensajes.length === 0 && <Text style={{ color: colors.text, fontSize: 16, lineHeight: 24 }}>Escribe una pregunta. El asistente solo consulta información.</Text>}
    {state.mensajes.map((message, index) => <View key={index} style={{ gap: 8 }}>
      <View style={{ padding: 16, backgroundColor: colors.secondary, borderRadius: 8 }}><Text style={{ color: colors.text, fontWeight: '600' }}>Tú</Text><Text style={{ color: colors.text, fontSize: 16, lineHeight: 24 }}>{message.pregunta}</Text></View>
      <View style={{ padding: 16, borderLeftWidth: 3, borderLeftColor: colors.primary }}><Text style={{ color: colors.text, fontWeight: '600' }}>Asistente</Text>
        <Text style={{ color: colors.text, fontSize: 16, lineHeight: 24 }}>{message.resultado.respuesta}</Text>
        <Text style={{ color: colors.text }}>Alcance consultado: {message.resultado.contextoEfectivo.alcance.tipo}. Zona: {message.resultado.contextoEfectivo.zonaHoraria}.</Text>
        {message.resultado.contextoEfectivo.proyectos.map(project => <Text key={project.proyectoId} style={{ color: colors.text }}>{project.nombre ?? 'Proyecto'}{project.espacioNombre ? ` — ${project.espacioNombre}` : ''}</Text>)}
        {!message.resultado.contextoEfectivo.completo && <Text style={{ color: colors.text }}>Resultado parcial; no representa un total global.</Text>}
      </View>
    </View>)}
  </ChatComposer>;
}
