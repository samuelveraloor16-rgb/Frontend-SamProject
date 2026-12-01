import { Pressable, Text, TextInput, View } from 'react-native';
import { colors } from '../theme/colors';

/** Presentación compartida; no acepta eventos ni texto de consulta. */
export function ChatDisabledComposer({ preview = false }: { preview?: boolean }) {
  return <View style={{ gap: 12 }}>
    <Text style={{ color: colors.text, fontSize: 14, lineHeight: 20, fontWeight: '600' }}>Consulta</Text>
    <TextInput accessibilityLabel={preview ? 'Consulta de ejemplo, deshabilitada' : 'Consulta, deshabilitada'}
      accessibilityHint={preview ? 'Campo decorativo. No admite escritura ni envía consultas.' : 'Campo deshabilitado. No admite escritura ni envía consultas.'}
      accessibilityState={{ disabled: true }} editable={false} autoFocus={false}
      showSoftInputOnFocus={false} autoComplete="off" importantForAutofill="no" multiline
      allowFontScaling value="" placeholder={preview ? 'Consulta deshabilitada en esta vista previa' : 'El asistente no está disponible por ahora'}
      placeholderTextColor={colors.text} style={{ borderWidth: 1, borderColor: colors.primary,
        borderRadius: 8, padding: 12, color: colors.text, fontSize: 16, lineHeight: 24,
        textAlignVertical: 'top', minHeight: 64 }} />
    <Text style={{ color: colors.text, fontSize: 14, lineHeight: 20 }}>{preview
      ? 'Escritura y envío deshabilitados. No hay conexión con el proyecto ni con un proveedor.'
      : 'El asistente no está disponible por ahora. Puedes seguir usando el proyecto. Escritura y envío deshabilitados.'}</Text>
    <Pressable disabled accessibilityRole="button" accessibilityLabel="Enviar consulta"
      accessibilityHint={preview ? 'No disponible en la vista previa sin conexión.' : 'Envío no disponible.'} accessibilityState={{ disabled: true }}
      style={{ backgroundColor: colors.primary, borderRadius: 8, minHeight: 48,
        minWidth: 48, padding: 12, alignItems: 'center', justifyContent: 'center' }}>
      <Text style={{ color: colors.background, fontSize: 16, lineHeight: 24, fontWeight: '600' }}>Enviar · deshabilitado</Text>
    </Pressable>
  </View>;
}
