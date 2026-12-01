import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { ChatDisabledComposer } from '../../components/ChatDisabledComposer';
import { SafeAreaView } from 'react-native-safe-area-context';
import { colors } from '../../theme/colors';

/** Escenarios gráficos cerrados, nunca permisos ni estados procedentes de API. */
export type ChatPreviewScenario =
  | 'acceso-pendiente' | 'acceso-denegado' | 'asistente-deshabilitado'
  | 'vacio' | 'mensajes' | 'carga' | 'error' | 'proveedor-no-disponible';

const notices: Record<ChatPreviewScenario, string> = {
  'acceso-pendiente': 'Esperando confirmación de acceso. No se está verificando ninguna cuenta.',
  'acceso-denegado': 'Este proyecto no está disponible o no tienes acceso.',
  'asistente-deshabilitado': 'El asistente está deshabilitado en este espacio.',
  vacio: 'Aún no hay mensajes en esta sesión de ejemplo.',
  mensajes: 'Conversación ficticia. Ninguna respuesta procede de un asistente real.',
  carga: 'Consultando… Estado ilustrativo; no hay ninguna consulta en curso.',
  error: 'No se pudo obtener una respuesta. Error ilustrativo, sin solicitud remota.',
  'proveedor-no-disponible': 'El asistente no está disponible por ahora. Puedes seguir usando el proyecto. Situación ficticia.',
};

export function PreviewProjectHeader({ showFictionalProject }: { showFictionalProject: boolean }) {
  return <View style={styles.header}>
    <Text accessibilityRole="header" style={styles.title}>Asistente</Text>
    {showFictionalProject && <>
      <Text style={styles.body}>Proyecto ficticio: Jardín de papel</Text>
      <Text style={styles.help}>Solo consulta · ejemplo sin datos reales</Text>
    </>}
    <View style={styles.rule} accessible={false} />
  </View>;
}

/** Copia de muestra cerrada: no acepta texto protegido ni modelos de dominio. */
export function PreviewMessage({ author }: { author: 'usuario' | 'asistente' }) {
  const user = author === 'usuario';
  return <View style={user ? styles.question : styles.answer}>
    <Text style={styles.role}>{user ? 'Tú' : 'Asistente'} · mensaje ficticio</Text>
    <Text style={styles.body}>{user
      ? '¿Qué tema se trata en este ejemplo?'
      : 'Este ejemplo trata sobre un jardín de papel imaginario. Es texto de muestra, no una respuesta generada.'}</Text>
  </View>;
}

export function PreviewHistory({ empty }: { empty: boolean }) {
  return <View style={styles.section}>
    <Text accessibilityRole="header" style={styles.role}>Historial de esta sesión ficticia</Text>
    <Text style={styles.help}>Ejemplo de historial temporal. No se envía como contexto ni se guarda.</Text>
    {!empty && <><PreviewMessage author="usuario" /><PreviewMessage author="asistente" /></>}
  </View>;
}

export function PreviewDisabledComposer() {
  return <ChatDisabledComposer preview />;
}

/** No montar en App, rutas, Auth o ChatHost. Sin callbacks ni entrada de datos reales. */
export function ChatVisualPreview({ scenario }: { scenario: ChatPreviewScenario }) {
  const showContent = scenario === 'vacio' || scenario === 'mensajes' || scenario === 'carga'
    || scenario === 'error' || scenario === 'proveedor-no-disponible';
  return <SafeAreaView style={styles.safe}>
    <ScrollView contentContainerStyle={styles.content}>
      <Text style={styles.preview}>Vista previa — sin conexión</Text>
      <PreviewProjectHeader showFictionalProject={showContent} />
      {showContent && <Text style={styles.help}>
        Escenario de acceso confirmado FICTICIO. No autoriza acceso real.
      </Text>}
      {showContent && <PreviewHistory empty={scenario === 'vacio'} />}
      <View style={styles.section} accessibilityState={{ busy: scenario === 'carga' }}>
        <Text style={styles.role}>Aviso · estado de muestra</Text>
        <Text style={styles.body}>{notices[scenario]}</Text>
      </View>
      {showContent && <PreviewDisabledComposer />}
    </ScrollView>
  </SafeAreaView>;
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background },
  content: { flexGrow: 1, padding: 16, gap: 16, width: '100%', maxWidth: 640, alignSelf: 'center' },
  preview: { color: colors.primary, fontSize: 14, lineHeight: 20, fontWeight: '600' },
  header: { gap: 8 },
  title: { color: colors.primary, fontSize: 20, lineHeight: 28, fontWeight: '600' },
  body: { color: colors.text, fontSize: 16, lineHeight: 24 },
  help: { color: colors.text, fontSize: 14, lineHeight: 20 },
  role: { color: colors.text, fontSize: 14, lineHeight: 20, fontWeight: '600' },
  rule: { backgroundColor: colors.tertiary, minHeight: 3, width: 56, marginTop: 8 },
  section: { gap: 12 },
  question: { backgroundColor: colors.secondary, borderRadius: 8, padding: 16, gap: 8 },
  answer: { borderLeftColor: colors.primary, borderLeftWidth: 3, paddingLeft: 16, gap: 8 },
  input: { borderWidth: 1, borderColor: colors.primary, borderRadius: 8, padding: 12,
    color: colors.text, fontSize: 16, lineHeight: 24, textAlignVertical: 'top', minHeight: 64 },
  button: { backgroundColor: colors.primary, borderRadius: 8, minHeight: 48,
    minWidth: 48, padding: 12, alignItems: 'center', justifyContent: 'center' },
  buttonText: { color: colors.background, fontSize: 16, lineHeight: 24, fontWeight: '600' },
});
