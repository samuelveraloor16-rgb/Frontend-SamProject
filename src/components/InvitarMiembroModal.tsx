import { useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Modal, Platform, Pressable, Text, TextInput, ToastAndroid, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useQueryClient } from '@tanstack/react-query';
import { invitarMiembro } from '../api/espacios';
import type { RolEspacio } from '../api/types';
import { PickerModal } from './PickerModal';
import { useOperacionInvitacion, useSesionInvitaciones } from '../hooks/useInvitaciones';
import { refrescarTrasInvitacion } from '../lib/invitaciones';
import { colors } from '../theme/colors';

const ROL_LABEL: Record<RolEspacio, string> = { ADMINISTRADOR: 'Administrador', MIEMBRO: 'Miembro' };

/** Formulario previo, extraído sin cambiar el flujo de emisión ni sus mensajes. */
export function InvitarModal({
  visible,
  espacioId,
  espacioNombre,
  onCerrar,
  permitido,
}: {
  visible: boolean;
  permitido: boolean;
  espacioId: string;
  espacioNombre: string;
  onCerrar: () => void;
}) {
  const [email, setEmail] = useState('');
  const [rol, setRol] = useState<RolEspacio>('MIEMBRO');
  const [rolPicker, setRolPicker] = useState(false);
  const { sello, vigente } = useSesionInvitaciones();
  const client = useQueryClient();
  const operation = useOperacionInvitacion(vigente);
  const state = useSyncExternalStore(operation.subscribe, operation.getSnapshot);
  const permisoActual = useRef(permitido);
  useLayoutEffect(() => { permisoActual.current = permitido; }, [permitido]);
  const cerrar = () => { operation.cancelar(); onCerrar(); };
  const refrescar = async () => { if (sello) await refrescarTrasInvitacion(client, sello, vigente); };
  const enviar = () => {
    if (!emailValido || !permisoActual.current) return;
    void operation.ejecutar(() => invitarMiembro(espacioId, { email: email.trim().toLowerCase(), rol }), async () => {
      if (!vigente()) return;
      setEmail(''); setRol('MIEMBRO'); setRolPicker(false);
      if (Platform.OS === 'android') ToastAndroid.show('Invitación enviada correctamente', ToastAndroid.SHORT);
      onCerrar();
      await refrescar();
    }, 'Invitación enviada correctamente', async () => {
      await refrescar();
      if (vigente()) await client.invalidateQueries({ queryKey: ['espacio', espacioId] });
    }, true);
  };
  const emailValido = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={cerrar}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        className="flex-1 justify-end bg-black/40"
      >
        <View className="rounded-t-3xl bg-background px-5 pb-10 pt-3">
          <View className="mx-auto mb-3 h-1.5 w-12 rounded-full bg-secondary" />
          <Text style={{ fontFamily: 'Georgia' }} className="text-[18px] text-primary">
            Invitar a {espacioNombre || 'este espacio'}
          </Text>
          <Text className="mt-1 text-[13px] leading-5 text-text opacity-80">
            Escribe el correo de una cuenta ya registrada. La invitación aparecerá en su
            cuenta durante siete días. No enviamos correos externos.
          </Text>
          <TextInput
            accessibilityLabel="Correo del invitado"
            editable={!state.pendiente}
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="email-address"
            autoFocus
            value={email}
            onChangeText={(t) => {
              setEmail(t);
              operation.limpiarMensaje();
            }}
            placeholder="correo@ejemplo.com"
            placeholderTextColor="#8A968E"
            className="mt-4 min-h-[48px] rounded-xl border border-secondary bg-white px-4 text-[15px] text-text"
          />
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Rol de la invitación: ${ROL_LABEL[rol]}`}
            disabled={state.pendiente}
            onPress={() => setRolPicker(true)}
            className="mt-3 flex-row items-center justify-between rounded-xl border border-secondary bg-white px-4 py-3 active:bg-secondary"
          >
            <View>
              <Text className="text-[11px] text-text opacity-60">Rol</Text>
              <Text className="text-[15px] font-semibold text-text">{ROL_LABEL[rol]}</Text>
            </View>
            <Ionicons name="chevron-down" size={18} color={colors.primary} />
          </Pressable>

          {state.mensaje !== '' && <Text accessibilityLiveRegion="polite" className="mt-3 text-[14px] leading-5 text-text">{state.mensaje}</Text>}
          {!permitido && <Text accessibilityLiveRegion="polite" className="mt-3 text-[14px] text-text">No puedes enviar mientras se comprueba tu rol o si ya no eres administrador. Puedes conservar los datos o cerrar.</Text>}

          <View className="mt-4 flex-row gap-3">
            <Pressable
              accessibilityRole="button"
              onPress={cerrar}
              className="flex-1 items-center rounded-xl border border-secondary py-3 active:bg-secondary"
            >
              <Text className="text-[15px] font-semibold text-text">Cerrar</Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Enviar invitación"
              disabled={!emailValido || state.pendiente || !permitido}
              onPress={enviar}
              className={`flex-1 items-center rounded-xl py-3 ${!emailValido || state.pendiente || !permitido ? 'bg-[#3F6E5B] opacity-60' : 'bg-primary'}`}
            >
              {state.pendiente ? (
                <ActivityIndicator color="#F7F8F5" />
              ) : (
                <Text className="text-[15px] font-semibold text-[#F7F8F5]">Enviar</Text>
              )}
            </Pressable>
          </View>
        </View>
      </KeyboardAvoidingView>
      <PickerModal<RolEspacio>
        visible={rolPicker}
        titulo="Rol en el espacio"
        opciones={[
          { valor: 'MIEMBRO', etiqueta: 'Miembro', detalle: 'Ve y trabaja en proyectos y tareas' },
          { valor: 'ADMINISTRADOR', etiqueta: 'Administrador', detalle: 'Invita, quita miembros y elimina proyectos' },
        ]}
        valor={rol}
        onSeleccionar={(v) => { setRol(v ?? 'MIEMBRO'); operation.limpiarMensaje(); }}
        onCerrar={() => setRolPicker(false)}
        mostrarLimpiar={false}
      />
    </Modal>
  );
}
