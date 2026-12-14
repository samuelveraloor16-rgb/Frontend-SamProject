import { useCallback, useMemo, useState } from 'react';
import {
  AccessibilityInfo,
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  Text,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { crearTarea, type CrearTareaInput } from '../api/tareas';
import { mensajeDeError } from '../api/client';
import { colors } from '../theme/colors';
import { ScreenHeader } from '../components/ScreenHeader';
import { FormField } from '../components/FormField';
import { FechaLimiteField } from '../components/FechaLimiteField';
import { PickerModal } from '../components/PickerModal';
import { PrioridadBadge } from '../components/PrioridadBadge';
import { PrimaryButton } from '../components/PrimaryButton';
import { ErrorBanner } from '../components/ErrorBanner';
import { SelectorDestinoCaptura } from '../components/SelectorDestinoCaptura';
import { claveDia, zonaIanaExplicita } from '../lib/fechas';
import {
  ETIQUETAS_PRIORIDAD_CAPTURA,
  PRIORIDADES_CAPTURA,
  construirPayloadCaptura,
  interpretarCaptura,
  puedeEnviarCaptura,
  type PrioridadCaptura,
} from '../lib/capturaRapida';
import {
  accesoDenegado,
  clavesInvalidacionTrasCrearTarea,
  crearGuardaEnvio,
  mensajeErrorEscritura,
  resultadoIncierto,
  validarTituloTarea,
} from '../lib/accionesProyecto';
import { invalidarClaves } from '../lib/cacheTareas';
import { useGuardaContexto } from '../lib/useGuardaContexto';
import type { RootStackParamList } from '../navigation/types';

type Nav = NativeStackNavigationProp<RootStackParamList>;

/**
 * Captura rápida experimental (Inicio y Mi día).
 *
 * Dos partes en una sola pantalla: el texto natural se interpreta con reglas
 * locales y el resultado se muestra como vista previa EDITABLE. Nada se envía
 * hasta que la persona confirma el título, la fecha, la prioridad y el destino
 * (espacio + proyecto elegidos, nunca inferidos).
 *
 * Reutiliza el POST existente `/proyectos/:proyectoId/tareas`; no crea
 * endpoints, no usa IA ni asigna responsable.
 */
export function CapturaRapidaScreen() {
  const navigation = useNavigation<Nav>();
  const queryClient = useQueryClient();
  const [zona, setZona] = useState<string | null>(() => zonaIanaExplicita());
  const [guardaEnvio] = useState(crearGuardaEnvio);
  const guardaContexto = useGuardaContexto('captura-rapida');

  const [texto, setTexto] = useState('');
  const [textoAplicado, setTextoAplicado] = useState('');
  const [titulo, setTitulo] = useState('');
  const [fechaCivil, setFechaCivil] = useState('');
  const [prioridad, setPrioridad] = useState<PrioridadCaptura>('MEDIA');
  const [avisos, setAvisos] = useState<string[]>([]);
  const [editado, setEditado] = useState(false);
  const [espacioId, setEspacioId] = useState<string | null>(null);
  const [proyectoId, setProyectoId] = useState<string | null>(null);
  const [pickerPrioridad, setPickerPrioridad] = useState(false);
  const [tocadoTitulo, setTocadoTitulo] = useState(false);
  const [incierto, setIncierto] = useState(false);
  const [accesoPerdido, setAccesoPerdido] = useState(false);
  const [mensaje, setMensaje] = useState('');

  // Permite recuperar la zona si al abrir no estaba disponible; una zona ya
  // acreditada no se sustituye en caliente.
  useFocusEffect(
    useCallback(() => {
      setZona((actual) => actual ?? zonaIanaExplicita());
    }, []),
  );

  const hoy = zona ? claveDia(new Date().toISOString(), zona) : null;

  const aplicarInterpretacion = (valor: string) => {
    if (!hoy) return;
    const resultado = interpretarCaptura(valor, hoy);
    setTitulo(resultado.titulo);
    setPrioridad(resultado.prioridad ?? 'MEDIA');
    setFechaCivil(resultado.fecha?.civil ?? '');
    setAvisos(resultado.avisos);
    setTocadoTitulo(false);
    setTextoAplicado(valor);
  };

  const cambiarTexto = (valor: string) => {
    setTexto(valor);
    setMensaje('');
    if (!editado) aplicarInterpretacion(valor);
  };

  const editarTitulo = (valor: string) => {
    setTitulo(valor);
    setEditado(true);
    setMensaje('');
  };
  const editarFecha = (valor: string) => {
    setFechaCivil(valor);
    setEditado(true);
    setMensaje('');
  };
  const editarPrioridad = (valor: PrioridadCaptura | undefined) => {
    setPickerPrioridad(false);
    if (!valor) return;
    setPrioridad(valor);
    setEditado(true);
    setMensaje('');
  };

  const cambiarEspacio = (id: string | null) => {
    setEspacioId(id);
    setProyectoId(null);
    setAccesoPerdido(false);
    setMensaje('');
  };
  const cambiarProyecto = (id: string | null) => {
    setProyectoId(id);
    setAccesoPerdido(false);
    setMensaje('');
  };

  const payload = useMemo(
    () =>
      zona
        ? construirPayloadCaptura({ titulo, fechaCivil, prioridad }, zona)
        : { input: null, errorTitulo: null, errorFecha: null },
    [titulo, fechaCivil, prioridad, zona],
  );
  const errorTitulo = validarTituloTarea(titulo);

  const crear = useMutation({
    retry: false,
    mutationFn: (operacion: { proyectoId: string; input: CrearTareaInput; vigente: () => boolean }) =>
      crearTarea(operacion.proyectoId, operacion.input),
    onSuccess: (tarea, operacion) => {
      // El backend ya creó la tarea: la caché se refresca aunque la pantalla
      // haya cambiado. Un callback tardío no navega desde otro contexto.
      invalidarClaves(queryClient, clavesInvalidacionTrasCrearTarea(operacion.proyectoId));
      guardaEnvio.liberar();
      if (!operacion.vigente()) return;
      AccessibilityInfo.announceForAccessibility?.('Tarea creada');
      navigation.replace('TareaDetalle', { tareaId: tarea.id });
    },
    onError: (error, operacion) => {
      guardaEnvio.liberar();
      if (accesoDenegado(error)) {
        // Permisos actuales: se retira el destino denegado y se ofrecen los
        // que siguen disponibles; la tarea no se presenta como creada.
        setAccesoPerdido(true);
        setProyectoId(null);
        setMensaje('Ese espacio o proyecto ya no está disponible o no tienes acceso. Elige otro destino.');
        void queryClient.invalidateQueries({ queryKey: ['espacios'] });
        void queryClient.invalidateQueries({ queryKey: ['proyectos'] });
        return;
      }
      if (!operacion.vigente()) return;
      // Un resultado incierto conserva todos los campos editables, bloquea el
      // reenvío automático y pide comprobar el proyecto.
      setIncierto(resultadoIncierto(error));
      setMensaje(mensajeErrorEscritura(error, mensajeDeError(error)));
    },
  });

  const bloqueado = crear.isPending || incierto;
  const disponible = puedeEnviarCaptura({
    zona,
    espacioId,
    proyectoId,
    proyectoDisponible: proyectoId !== null && !accesoPerdido,
    errorTitulo,
    errorFecha: payload.errorFecha,
    enviando: crear.isPending,
    resultadoIncierto: incierto,
  });

  const enviar = () => {
    if (!disponible) return;
    if (!zona) return;
    const resultado = construirPayloadCaptura({ titulo, fechaCivil, prioridad }, zona);
    if (!resultado.input) {
      setTocadoTitulo(true);
      if (resultado.errorFecha) setMensaje(resultado.errorFecha);
      return;
    }
    guardaEnvio.intentar(() => {
      setMensaje('');
      crear.mutate({ proyectoId: proyectoId!, input: resultado.input!, vigente: guardaContexto.capturar() });
    });
  };

  if (!zona) {
    return (
      <View className="flex-1 bg-background">
        <ScreenHeader titulo="Captura rápida" />
        <View className="flex-1 justify-center px-5">
          <View className="rounded-2xl border border-tertiary bg-[#FBF9EE] px-5 py-5">
            <Text accessibilityRole="header" className="text-[18px] font-semibold text-primary">
              Zona horaria no disponible
            </Text>
            <Text accessibilityLiveRegion="polite" className="mt-2 text-[14px] leading-5 text-text">
              La fecha límite necesita la zona IANA real del dispositivo. No se usará una zona fija
              ni un desfase silencioso, así que el envío está bloqueado hasta acreditarla.
            </Text>
            <View className="mt-4">
              <PrimaryButton titulo="Comprobar zona" onPress={() => setZona(zonaIanaExplicita())} />
            </View>
          </View>
        </View>
      </View>
    );
  }

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      className="flex-1 bg-background"
    >
      <ScreenHeader titulo="Captura rápida" subtitulo="Experimental · reglas en el dispositivo, sin IA" />

      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 20, paddingBottom: 48 }}>
        <View className="flex-row items-center gap-3">
          <View className="h-11 w-11 items-center justify-center rounded-xl bg-secondary">
            <Ionicons name="create-outline" size={22} color={colors.primary} />
          </View>
          <View className="flex-1">
            <Text style={{ fontFamily: 'Georgia' }} className="text-[22px] leading-7 text-primary">
              Escribe la tarea
            </Text>
            <Text className="mt-0.5 text-[13px] leading-5 text-text opacity-80">
              Reconoce «hoy», «mañana», fechas como 15/12 y «prioridad alta». Revisa siempre la
              vista previa antes de guardar.
            </Text>
          </View>
        </View>

        <FormField
          label="Texto"
          testID="captura-texto"
          accessibilityLabel="Texto de la tarea"
          value={texto}
          editable={!bloqueado}
          onChangeText={cambiarTexto}
          placeholder="p. ej. Comprar leche mañana prioridad alta"
          maxLength={200}
          multiline
          style={{ minHeight: 88, textAlignVertical: 'top' }}
        />

        {editado && texto !== textoAplicado ? (
          <View className="mb-4">
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Actualizar vista previa desde el texto"
              onPress={() => {
                setEditado(false);
                aplicarInterpretacion(texto);
              }}
              className="min-h-[48px] flex-row items-center gap-2 self-start rounded-xl border border-primary px-4 active:bg-secondary"
            >
              <Ionicons name="refresh-outline" size={18} color={colors.primary} />
              <Text className="text-[14px] font-semibold text-primary">Actualizar vista previa</Text>
            </Pressable>
            <Text className="mt-1 text-[12px] leading-4 text-text opacity-70">
              Ahora manda lo que editaste en la vista previa. Actualiza solo si quieres reemplazarlo
              con lo reconocido en el texto.
            </Text>
          </View>
        ) : null}

        <View className="mt-2 border-t border-secondary pt-4">
          <Text accessibilityRole="header" className="text-[16px] font-semibold text-text">
            Vista previa
          </Text>
          <Text className="mt-1 text-[12px] leading-4 text-text opacity-70">
            Todo es editable. Solo se envía cuando tocas «Guardar tarea».
          </Text>
        </View>

        {avisos.length > 0 ? (
          <View accessibilityLiveRegion="polite" className="mt-3 rounded-xl border border-tertiary bg-[#FBF9EE] px-4 py-3">
            {avisos.map((aviso) => (
              <Text key={aviso} className="text-[13px] leading-5 text-text">
                {aviso}
              </Text>
            ))}
          </View>
        ) : null}

        <View className="mt-4">
          <FormField
            label="Título"
            testID="captura-titulo"
            accessibilityLabel="Título de la tarea"
            value={titulo}
            editable={!bloqueado}
            onChangeText={editarTitulo}
            onBlur={() => setTocadoTitulo(true)}
            placeholder="Título de la tarea"
            maxLength={200}
            error={tocadoTitulo ? errorTitulo : null}
          />
        </View>

        <FechaLimiteField
          value={fechaCivil}
          onChange={editarFecha}
          disabled={bloqueado}
          nota={`Se enviará el último instante del día en ${zona} (23:59:59.999), sin offsets fijos.`}
        />

        <Text className="mb-1.5 text-[13px] font-semibold text-text">Prioridad</Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Prioridad: ${ETIQUETAS_PRIORIDAD_CAPTURA[prioridad]}`}
          accessibilityState={{ disabled: bloqueado, expanded: pickerPrioridad }}
          disabled={bloqueado}
          onPress={() => setPickerPrioridad(true)}
          className="mb-4 min-h-[52px] flex-row items-center justify-between rounded-xl border border-[#D5DFD8] bg-white px-4 py-3 active:bg-secondary"
        >
          <PrioridadBadge prioridad={prioridad} />
          <Ionicons name="chevron-down" size={18} color="#8A968E" />
        </Pressable>

        <SelectorDestinoCaptura
          espacioId={espacioId}
          proyectoId={proyectoId}
          onEspacio={cambiarEspacio}
          onProyecto={cambiarProyecto}
          disabled={bloqueado}
          onAccesoPerdido={() => {
            setAccesoPerdido(true);
            setProyectoId(null);
            setMensaje('Ese espacio ya no está disponible o no tienes acceso. Elige otro destino.');
          }}
        />

        <ErrorBanner mensaje={mensaje || null} />

        {incierto ? (
          <View className="mb-4 rounded-xl border border-tertiary bg-[#FBF9EE] px-4 py-3">
            <Text accessibilityLiveRegion="polite" className="text-[13px] leading-5 text-text">
              No confirmamos si la tarea se creó. Abre el proyecto y actualízalo antes de volver a
              intentarlo. No se reintentó automáticamente.
            </Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Ya comprobé el proyecto, permitir otro intento"
              onPress={() => {
                setIncierto(false);
                setMensaje('');
              }}
              className="mt-2 min-h-[44px] justify-center self-start"
            >
              <Text className="text-[14px] font-semibold text-primary">
                Ya comprobé el proyecto, permitir otro intento
              </Text>
            </Pressable>
          </View>
        ) : null}

        {crear.isPending ? (
          <View className="mb-2 flex-row items-center gap-2">
            <ActivityIndicator color={colors.primary} />
            <Text className="text-[13px] text-text">Guardando tarea…</Text>
          </View>
        ) : null}

        <PrimaryButton
          titulo={crear.isPending ? 'Guardando…' : 'Guardar tarea'}
          onPress={enviar}
          cargando={crear.isPending}
          deshabilitado={!disponible}
          testID="captura-guardar"
        />
      </ScrollView>

      <PickerModal<PrioridadCaptura>
        visible={pickerPrioridad}
        titulo="Prioridad"
        opciones={PRIORIDADES_CAPTURA.map((valor) => ({
          valor,
          etiqueta: ETIQUETAS_PRIORIDAD_CAPTURA[valor],
        }))}
        valor={prioridad}
        onSeleccionar={editarPrioridad}
        onCerrar={() => setPickerPrioridad(false)}
        mostrarLimpiar={false}
        limpiarEtiqueta="Media"
      />
    </KeyboardAvoidingView>
  );
}
