import { useEffect, useRef, useState, type ComponentRef } from 'react';
import {
  AccessibilityInfo,
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { crearTareaRapida } from '../api/tareas';
import { obtenerEspacio } from '../api/espacios';
import { mensajeDeError } from '../api/client';
import { colors } from '../theme/colors';
import type { RootStackParamList } from '../navigation/types';
import { ScreenHeader } from '../components/ScreenHeader';
import {
  clavesInvalidacionTrasCrearTareaRapida,
  accesoDenegado,
  crearGuardaEnvio,
  mensajeErrorEscritura,
  resultadoIncierto,
} from '../lib/accionesProyecto';
import { invalidarClaves } from '../lib/cacheTareas';
import { useGuardaContexto } from '../lib/useGuardaContexto';

type Ruta = RouteProp<RootStackParamList, 'TareaRapida'>;

/**
 * Tarea rápida → Bandeja de entrada (RF-13, máximo dos toques):
 * toque 1 al abrir (FAB), toque 2 en «Guardar». Un único campo; el backend la
 * coloca en la Bandeja del espacio indicado o en la del espacio personal.
 *
 * El contenido es desplazable con la zona segura inferior y el ajuste al
 * teclado Android del resto de formularios: el botón y el error siguen
 * alcanzables sin cerrar el teclado ni con texto grande.
 */
export function TareaRapidaScreen() {
  const route = useRoute<Ruta>();
  const espacioId = route.params?.espacioId;
  const consecutivas = route.params?.origen === 'bandeja';
  const navigation = useNavigation();
  const queryClient = useQueryClient();
  const insets = useSafeAreaInsets();
  const inputRef = useRef<ComponentRef<typeof TextInput>>(null);
  const [guardaEnvio, setGuardaEnvio] = useState(crearGuardaEnvio);
  const [titulo, setTitulo] = useState('');
  const [sinConfirmar, setSinConfirmar] = useState(false);
  const [sinAcceso, setSinAcceso] = useState(false);
  const revisionTitulo = useRef(0);

  /** Contexto de la intención: el espacio cuya Bandeja recibe la tarea. */
  const claveContexto = `rapida:${espacioId ?? 'personal'}:${consecutivas ? 'bandeja' : 'retorno'}`;
  const guardaContexto = useGuardaContexto(claveContexto);

  // Solo para mostrar el destino real; la creación no depende de esta consulta.
  const espacioQuery = useQuery({
    queryKey: ['espacio', espacioId],
    queryFn: () => obtenerEspacio(espacioId!),
    enabled: !!espacioId,
    staleTime: 60_000,
  });

  useEffect(() => {
    const t = setTimeout(() => inputRef.current?.focus(), 150);
    return () => clearTimeout(t);
  }, []);

  const guardar = useMutation({
    retry: false,
    mutationFn: ({ titulo: t, espacioId }: {
      titulo: string; espacioId?: string; vigente: () => boolean;
      revision: number; consecutivas: boolean; liberar: () => void;
    }) => crearTareaRapida(t.trim(), espacioId),
    onSuccess: (_tarea, operacion) => {
      // El backend ya guardó: refrescar siempre, aunque la pantalla ya no esté vigente.
      invalidarClaves(queryClient, clavesInvalidacionTrasCrearTareaRapida());
      operacion.liberar();
      // Un callback tardío no navega ni anuncia desde otra pantalla/contexto.
      if (!operacion.vigente()) return;
      AccessibilityInfo.announceForAccessibility?.('Tarea guardada en Bandeja de entrada');
      if (operacion.consecutivas) {
        // Editar durante el POST ya constituye otro borrador, incluso si su texto coincide.
        if (revisionTitulo.current === operacion.revision) {
          revisionTitulo.current++;
          setTitulo('');
        }
        inputRef.current?.focus();
      } else {
        navigation.goBack();
      }
    },
    onError: (error, operacion) => {
      operacion.liberar();
      if (!operacion.vigente()) return;
      if (accesoDenegado(error)) {
        setSinAcceso(true);
        setTitulo(''); // No conservar contenido protegido tras perder acceso.
        revisionTitulo.current++;
        return;
      }
      if (resultadoIncierto(error)) setSinConfirmar(true);
    },
  });
  const { reset: resetGuardar } = guardar;
  const [contextoAnterior, setContextoAnterior] = useState(claveContexto);
  if (contextoAnterior !== claveContexto) {
    setContextoAnterior(claveContexto);
    setGuardaEnvio(crearGuardaEnvio());
    setTitulo('');
    setSinConfirmar(false);
    setSinAcceso(false);
  }
  useEffect(() => resetGuardar(), [claveContexto, resetGuardar]);

  const valido = titulo.trim().length >= 1;
  const destino = espacioId
    ? espacioQuery.data
      ? `Bandeja de entrada de «${espacioQuery.data.nombre}»`
      : 'Bandeja de entrada de tu espacio'
    : 'Bandeja de entrada personal';
  const accesoPerdido = sinAcceso || (espacioQuery.isError && accesoDenegado(espacioQuery.error));
  const bloqueado = !valido || guardar.isPending || sinConfirmar || accesoPerdido;

  /** Botón y teclado comparten la misma guarda sincrónica: nunca dos POST. */
  const guardarTarea = () => {
    if (bloqueado) return;
    guardaEnvio.intentar(() => guardar.mutate({
      titulo, espacioId, vigente: guardaContexto.capturar(),
      revision: revisionTitulo.current, consecutivas, liberar: guardaEnvio.liberar,
    }));
  };

  if (accesoPerdido) {
    return (
      <View className="flex-1 bg-background">
        <ScreenHeader titulo="Nueva tarea rápida" />
        <Text accessibilityLiveRegion="polite" className="p-5 text-[14px] text-text">
          Este espacio ya no está disponible o no tienes acceso.
        </Text>
      </View>
    );
  }

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      className="flex-1 bg-background"
    >
      <ScreenHeader titulo="Nueva tarea rápida" subtitulo="Se guardará en Bandeja de entrada" />

      <ScrollView
        keyboardShouldPersistTaps="handled"
        className="flex-1"
        contentContainerStyle={{ padding: 20, paddingBottom: 48 + insets.bottom }}
      >
        <View className="h-12 w-12 items-center justify-center rounded-2xl bg-tertiary">
          <Ionicons name="flash-outline" size={24} color={colors.text} />
        </View>
        <Text
          style={{ fontFamily: 'Georgia' }}
          className="mt-4 text-[22px] leading-7 text-primary"
        >
          ¿Qué hay que hacer?
        </Text>
        <Text className="mt-1 text-[13px] text-text opacity-75">
          Escribe lo justo; ya la organizarás después desde la Bandeja.
        </Text>

        {/* Destino real: envuelve el nombre del espacio sin recortar el texto. */}
        <View className="mt-4 max-w-full flex-row items-center gap-2 self-start rounded-full border border-secondary bg-white px-3 py-1.5">
          <Ionicons name="file-tray-outline" size={15} color={colors.primary} />
          <Text className="shrink text-[12px] font-semibold text-text">{destino}</Text>
        </View>

        <TextInput
          ref={inputRef}
          testID="tarea-rapida-titulo"
          accessibilityLabel="Título de la tarea rápida"
          value={titulo}
          onChangeText={(t) => {
            revisionTitulo.current++;
            setTitulo(t);
            if (!guardar.isPending) guardar.reset();
          }}
          onSubmitEditing={guardarTarea}
          placeholder="p. ej. Comprar certificado SSL"
          placeholderTextColor="#8A968E"
          maxLength={200}
          returnKeyType="done"
          submitBehavior="submit"
          className="mt-5 min-h-[56px] rounded-2xl border border-secondary bg-white px-4 text-[17px] text-text"
        />

        {guardar.isError ? (
          <Text
            accessibilityLiveRegion="polite"
            className="mt-2 text-[13px] leading-5 text-[#B3261E]"
          >
            {mensajeErrorEscritura(guardar.error, mensajeDeError(guardar.error))}
          </Text>
        ) : null}

        {sinConfirmar ? (
          <Text
            accessibilityLiveRegion="polite"
            className="mt-2 text-[13px] leading-5 text-text opacity-80"
          >
            Vuelve a la Bandeja y actualízala para comprobar si la tarea se guardó antes de
            intentarlo otra vez.
          </Text>
        ) : null}

        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Guardar tarea rápida"
          accessibilityState={{
            disabled: bloqueado,
            busy: guardar.isPending,
          }}
          testID="tarea-rapida-guardar"
          disabled={bloqueado}
          onPress={guardarTarea}
          className={`mt-5 min-h-[56px] flex-row items-center justify-center gap-2 rounded-2xl ${
            bloqueado ? 'bg-[#3F6E5B] opacity-60' : 'bg-primary'
          }`}
        >
          {guardar.isPending ? (
            <>
              <ActivityIndicator color="#F7F8F5" />
              <Text className="text-[17px] font-semibold text-[#F7F8F5]">Guardando…</Text>
            </>
          ) : (
            <>
              <Ionicons name="checkmark" size={22} color="#F7F8F5" />
              <Text className="text-[17px] font-semibold text-[#F7F8F5]">Guardar</Text>
            </>
          )}
        </Pressable>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
