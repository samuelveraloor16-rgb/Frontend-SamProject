import { useCallback, useLayoutEffect, useRef, useState } from 'react';
import { Keyboard, Modal, Platform, Pressable, ScrollView, Text, View } from 'react-native';
import DateTimePicker, { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import { useFocusEffect } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import { entradaAIso } from '../lib/fechaEntrada';
import { colors } from '../theme/colors';
import { zonaDispositivo } from '../lib/fechas';

type Props = {
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
  /** Explica cuándo se guarda el día; por defecto, el inicio en la zona del dispositivo. */
  nota?: string;
};

// El Date nativo representa el día LOCAL visible, nunca el instante UTC de la API.
function fechaLocal(value: string): Date {
  if (!entradaAIso(value)) return new Date();
  const [year, month, day] = value.split('-').map(Number);
  return new Date(year, month - 1, day, 12);
}

function entradaLocal(date: Date): string | null {
  if (Number.isNaN(date.getTime())) return null;
  const value = `${String(date.getFullYear()).padStart(4, '0')}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
  return entradaAIso(value) ? value : null;
}

/** Solo para los formularios de alta y edición: elegir/quitar cambia el borrador,
 * no envía peticiones. Cada apertura descarta callbacks de aperturas anteriores. */
export function FechaLimiteField({ value, onChange, disabled = false, nota }: Props) {
  const [draft, setDraft] = useState<{ date: Date; token: object } | null>(null);
  const session = useRef<object | null>(null);
  const blocked = useRef(disabled);

  const cancel = useCallback(() => {
    const wasOpen = session.current !== null;
    session.current = null;
    setDraft(null);
    if (wasOpen && Platform.OS === 'android') void DateTimePickerAndroid.dismiss('date');
  }, []);

  useFocusEffect(useCallback(() => cancel, [cancel]));
  useLayoutEffect(() => {
    blocked.current = disabled;
    // Sincroniza la retirada del diálogo NATIVO con el formulario bloqueado,
    // antes de que pueda entregar otro evento; también descarta el borrador iOS.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (disabled) cancel();
  }, [disabled, cancel]);

  const open = () => {
    if (disabled || session.current) return;
    Keyboard.dismiss();
    const token = {};
    session.current = token;
    const initial = fechaLocal(value);
    if (Platform.OS === 'android') {
      DateTimePickerAndroid.open({
        value: initial,
        mode: 'date',
        display: 'calendar',
        positiveButton: { label: 'Aceptar', textColor: colors.primary },
        negativeButton: { label: 'Cancelar', textColor: colors.primary },
        onValueChange: (_event, date) => {
          if (session.current !== token || blocked.current) return;
          session.current = null;
          const next = entradaLocal(date);
          if (next !== null) onChange(next);
        },
        onDismiss: () => { if (session.current === token) session.current = null; },
      });
    } else {
      setDraft({ date: initial, token });
    }
  };

  const confirm = () => {
    if (!draft || session.current !== draft.token || blocked.current) return;
    const next = entradaLocal(draft.date);
    cancel();
    if (next !== null) onChange(next);
  };

  const label = value ? value.split('-').reverse().join('/') : 'Sin fecha límite';
  return (
    <View className="mb-4">
      <Text className="mb-1.5 text-[13px] font-semibold text-text">Fecha límite (opcional)</Text>
      <Text className="mb-2 text-[12px] text-text">
        {nota ?? `Al elegir un día se guarda su inicio en ${zonaDispositivo()}.`}
      </Text>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Fecha límite: ${label}`}
        accessibilityHint="Abre el selector de fecha"
        accessibilityState={{ disabled }}
        disabled={disabled}
        onPress={open}
        className="min-h-[52px] flex-row items-center gap-3 rounded-xl border border-[#D5DFD8] bg-white px-4 py-3"
      >
        <Ionicons name="calendar-outline" size={20} color={colors.primary} />
        <Text className="flex-1 text-[16px] text-text">{label}</Text>
        <Ionicons name="chevron-down" size={18} color={colors.text} />
      </Pressable>
      {value ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Quitar fecha límite"
          accessibilityState={{ disabled }}
          disabled={disabled}
          onPress={() => { if (!blocked.current) { cancel(); onChange(''); } }}
          className="min-h-[48px] justify-center self-start px-2"
        >
          <Text className="text-[14px] font-semibold text-primary">Quitar fecha</Text>
        </Pressable>
      ) : null}
      {Platform.OS === 'ios' && draft !== null && !disabled ? (
        <Modal transparent animationType="slide" onRequestClose={cancel}>
          <View className="flex-1 justify-end bg-black/40">
            <View accessibilityViewIsModal className="max-h-[85%] rounded-t-3xl bg-background px-5 pb-8 pt-5">
              <ScrollView>
                <Text accessibilityRole="header" className="text-[18px] font-semibold text-primary">Fecha límite</Text>
                <DateTimePicker
                  value={draft.date}
                  mode="date"
                  display="spinner"
                  locale="es-ES"
                  themeVariant="light"
                  textColor={colors.text}
                  onValueChange={(_event, date) => {
                    if (session.current === draft.token && !blocked.current && entradaLocal(date)) setDraft({ date, token: draft.token });
                  }}
                />
                <View className="flex-row flex-wrap justify-end gap-3">
                  <Pressable accessibilityRole="button" accessibilityLabel="Cancelar fecha límite" onPress={cancel} className="min-h-[48px] justify-center px-4">
                    <Text className="text-[16px] font-semibold text-primary">Cancelar</Text>
                  </Pressable>
                  <Pressable accessibilityRole="button" accessibilityLabel="Aceptar fecha límite" onPress={confirm} className="min-h-[48px] justify-center rounded-xl bg-primary px-5">
                    <Text className="text-[16px] font-semibold text-background">Aceptar</Text>
                  </Pressable>
                </View>
              </ScrollView>
            </View>
          </View>
        </Modal>
      ) : null}
    </View>
  );
}
