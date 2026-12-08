import { ActivityIndicator, Pressable, Text, useWindowDimensions } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { colors } from '../theme/colors';

type FabProps = {
  onPress: () => void;
  /** Etiqueta accesible cuando el botón es solo icono. */
  etiqueta?: string;
  /**
   * Texto visible que convierte el FAB en botón extendido. Se usa para dejar
   * inequívoco el destino («Tarea rápida · Bandeja»).
   */
  texto?: string;
  testID?: string;
  deshabilitado?: boolean;
  cargando?: boolean;
  ayuda?: string;
};

/**
 * Botón flotante de tarea rápida (RF-13). Puede ser circular (solo icono) o
 * extendido con texto visible; nunca hay dos en la misma pantalla.
 */
export function TareaFab({
  onPress,
  etiqueta = 'Nueva tarea rápida',
  texto,
  testID,
  deshabilitado = false,
  cargando = false,
  ayuda,
}: FabProps) {
  const { width } = useWindowDimensions();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={texto ?? etiqueta}
      accessibilityHint={ayuda}
      accessibilityState={{ disabled: deshabilitado, busy: cargando }}
      testID={testID}
      disabled={deshabilitado}
      onPress={onPress}
      hitSlop={8}
      style={({ pressed }) => ({
        position: 'absolute',
        right: 18,
        bottom: 26,
        minHeight: 52,
        height: texto ? undefined : 60,
        maxWidth: width - 36,
        minWidth: texto ? undefined : 60,
        width: texto ? undefined : 60,
        paddingHorizontal: texto ? 18 : 0,
        paddingVertical: texto ? 14 : 0,
        flexDirection: texto ? 'row' : 'column',
        gap: texto ? 8 : 0,
        borderRadius: texto ? 26 : 30,
        alignItems: 'center',
        justifyContent: 'center',
        opacity: deshabilitado ? 0.5 : 1,
        backgroundColor: pressed ? '#1C4738' : colors.primary,
        shadowColor: '#000',
        shadowOpacity: 0.22,
        shadowRadius: 8,
        shadowOffset: { width: 0, height: 3 },
        elevation: 6,
      })}
    >
      {cargando ? <ActivityIndicator color="#F7F8F5" /> : <Ionicons name="add" size={texto ? 22 : 30} color="#F7F8F5" />}
      {texto ? (
        <Text style={{ color: '#F7F8F5', fontSize: 14, fontWeight: '600', flexShrink: 1 }}>{texto}</Text>
      ) : null}
    </Pressable>
  );
}
