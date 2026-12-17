import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  Text,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  actualizarTarea,
  cambiarEstadoTarea,
  eliminarTarea,
  obtenerTarea,
  type ActualizarTareaInput,
} from '../api/tareas';
import { obtenerProyecto } from '../api/proyectos';
import { obtenerEspacio } from '../api/espacios';
import { mensajeDeError } from '../api/client';
import { colors } from '../theme/colors';
import type { RootStackParamList } from '../navigation/types';
import type { EstadoTarea, PrioridadTarea, Proyecto, Tarea, TareaDetalle } from '../api/types';
import { ScreenHeader } from '../components/ScreenHeader';
import { FormField } from '../components/FormField';
import { FechaLimiteField } from '../components/FechaLimiteField';
import { PickerModal } from '../components/PickerModal';
import { PrioridadBadge, PRIORIDAD_ORDEN } from '../components/PrioridadBadge';
import { formatFechaCorta } from '../lib/format';
import { entradaAIso, isoAEntrada } from '../lib/fechaEntrada';
import { ComentariosSection } from '../components/ComentariosSection';
import { PrimaryButton } from '../components/PrimaryButton';
import { accesoComentariosDenegado, comentariosKey } from '../lib/comentariosLectura';
import { accesoDenegado, clavesInvalidacionTrasEditarTarea, resultadoIncierto } from '../lib/accionesProyecto';
import { invalidarClaves } from '../lib/cacheTareas';
import { MoverTarea } from '../components/MoverTarea';
import { SelectorEtiquetasTarea } from '../components/SelectorEtiquetasTarea';
import { CrearSubtareaForm } from '../components/CrearSubtareaForm';
import { SelectorResponsableTarea } from '../components/SelectorResponsableTarea';
import { useGuardaContexto } from '../lib/useGuardaContexto';
import { getTokenVersion } from '../api/tokenStorage';
import { AdjuntosSection } from '../components/AdjuntosSection';
import { RecurrenciaField } from '../components/RecurrenciaField';
import { ProximaTarea } from '../components/ProximaTarea';
import { prepararRecurrencia, verificarRecurrenciaGuardada, frecuenciasTarea, type SeleccionRecurrencia } from '../lib/recurrenciaTarea';

type Ruta = RouteProp<RootStackParamList, 'TareaDetalle'>;
type Nav = NativeStackNavigationProp<RootStackParamList>;
type EdicionTarea = {
  tareaId: string;
  proyectoId: string;
  espacioId?: string;
  cambios: ActualizarTareaInput;
  version: number;
  vigente: () => boolean;
  terminar: () => void;
};

const PRIORIDAD_ETIQUETA: Record<PrioridadTarea, string> = {
  BAJA: 'Baja',
  MEDIA: 'Media',
  ALTA: 'Alta',
  URGENTE: 'Urgente',
};

const ESTADO_ETIQUETA: Record<EstadoTarea, string> = {
  PENDIENTE: 'Pendiente',
  EN_CURSO: 'En curso',
  HECHA: 'Hecha',
};

const ESTADO_SIGUIENTE: Record<EstadoTarea, EstadoTarea> = {
  PENDIENTE: 'EN_CURSO',
  EN_CURSO: 'HECHA',
  HECHA: 'PENDIENTE',
};

const ESTADO_ICON: Record<EstadoTarea, keyof typeof Ionicons.glyphMap> = {
  PENDIENTE: 'ellipse-outline',
  EN_CURSO: 'time-outline',
  HECHA: 'checkmark-circle',
};

/**
 * Detalle de tarea (RF-12): carga el detalle (GET /tareas/:id) y delega el
 * formulario en `DetalleContenido`, que inicializa su estado desde las props.
 */
export function TareaDetalleScreen() {
  const route = useRoute<Ruta>();
  const { tareaId } = route.params;
  const queryClient = useQueryClient();

  const tareaQuery = useQuery({
    queryKey: ['tarea', tareaId],
    queryFn: () => obtenerTarea(tareaId),
    retry: (count, error) => !accesoComentariosDenegado(error) && count < 2,
  });
  const tarea = tareaQuery.data ?? null;

  const proyectoQuery = useQuery({
    queryKey: ['proyecto', tarea?.proyectoId],
    enabled: !!tarea?.proyectoId,
    queryFn: () => obtenerProyecto(tarea!.proyectoId),
    retry: (count, error) => !accesoComentariosDenegado(error) && count < 2,
  });
  const proyecto = proyectoQuery.data ?? null;
  const espacioQuery = useQuery({ queryKey: ['espacio', proyecto?.espacioId], enabled: !!proyecto?.espacioId,
    queryFn: () => obtenerEspacio(proyecto!.espacioId), refetchOnMount: 'always', retry: false });
  const accesoPerdido = accesoComentariosDenegado(tareaQuery.error) ||
    accesoComentariosDenegado(proyectoQuery.error);
  useEffect(() => {
    if (accesoPerdido) queryClient.removeQueries({ queryKey: comentariosKey(tareaId), exact: true });
  }, [accesoPerdido, queryClient, tareaId]);

  if (tareaQuery.isLoading) {
    return (
      <View className="flex-1 bg-background">
        <ScreenHeader titulo="Detalle de tarea" />
        <View className="flex-1 items-center justify-center">
          <ActivityIndicator size="large" color={colors.primary} />
        </View>
      </View>
    );
  }

  if (accesoPerdido || tareaQuery.isError || !tarea) {
    return (
      <View className="flex-1 bg-background">
        <ScreenHeader titulo="Detalle de tarea" />
        <View className="flex-1 justify-center px-5">
          <View className="rounded-2xl border border-[#E5B8B3] bg-[#FAE8E6] px-5 py-5">
            <Text className="text-[14px] leading-5 text-[#8C2F28]">
              {accesoPerdido ? 'Esta tarea ya no está disponible o no tienes acceso' :
                `No pudimos cargar la tarea. ${mensajeDeError(tareaQuery.error)}`}
            </Text>
            {!accesoPerdido ? <Pressable
              accessibilityRole="button"
              onPress={() => void tareaQuery.refetch()}
              className="mt-3 self-start rounded-full border border-[#8C2F28] px-4 py-2"
            >
              <Text className="text-[13px] font-semibold text-[#8C2F28]">Reintentar</Text>
            </Pressable> : null}
          </View>
        </View>
      </View>
    );
  }

  return (
    <DetalleContenido
      key={`${getTokenVersion()}:${tarea.id}:${tarea.proyectoId}:${proyecto?.espacioId ?? ''}`}
      tarea={tarea}
      proyecto={proyecto}
      puedeMover={proyectoQuery.isSuccess && !proyectoQuery.isError && proyecto?.id === tarea.proyectoId && !proyecto.archivado}
      puedePreguntar={proyectoQuery.isSuccess && !proyectoQuery.isError && !proyecto?.archivado && espacioQuery.isSuccess
        && espacioQuery.isFetchedAfterMount && !espacioQuery.isFetching && espacioQuery.data.asistenteActivo === true}
      rolActual={espacioQuery.data?.miRol ?? null}
    />
  );
}

type DetalleContenidoProps = {
  tarea: TareaDetalle;
  proyecto: Proyecto | null;
  puedeMover: boolean;
  puedePreguntar: boolean;
  rolActual: 'ADMINISTRADOR' | 'MIEMBRO' | null;
};

/**
 * Formulario de edición de la tarea. El estado inicial viene de las props;
 * solo los campos modificados viajan en el PATCH (contrato §4).
 * Un proyecto archivado deja la tarea en solo lectura.
 */
function DetalleContenido({
  tarea,
  proyecto,
  puedeMover,
  puedePreguntar,
  rolActual,
}: DetalleContenidoProps) {
  const navigation = useNavigation<Nav>();
  const queryClient = useQueryClient();
  const tareaId = tarea.id;
  const [accesoPerdido, setAccesoPerdido] = useState(false);
  const [operacionPendiente, setOperacionPendiente] = useState(false);
  const [incierto, setIncierto] = useState(false);
  const operacion = useRef<object | null>(null);
  const contexto = useGuardaContexto(`${tareaId}:${tarea.proyectoId}:${proyecto?.espacioId ?? ''}`);
  const soloLectura = proyecto?.archivado === true || !puedeMover || accesoPerdido;
  const bloqueado = soloLectura || operacionPendiente || incierto;
  const iniciarOperacion = () => {
    if (bloqueado || operacion.current) return null;
    const token = {};
    operacion.current = token;
    setOperacionPendiente(true);
    return () => {
      if (operacion.current !== token) return;
      operacion.current = null; setOperacionPendiente(false);
    };
  };

  const [titulo, setTitulo] = useState(tarea.titulo);
  const [descripcion, setDescripcion] = useState(tarea.descripcion ?? '');
  const [prioridad, setPrioridad] = useState<PrioridadTarea>(tarea.prioridad);
  const [fechaLimite, setFechaLimite] = useState(
    tarea.fechaLimite ? isoAEntrada(tarea.fechaLimite) : '',
  );
  // Un refetch concurrente no convierte controles intactos en ediciones del usuario.
  const [fechaBase, setFechaBase] = useState(() => ({ iso: tarea.fechaLimite,
    control: tarea.fechaLimite ? isoAEntrada(tarea.fechaLimite) : '' }));
  const [recurrenciaBase, setRecurrenciaBase] = useState(tarea.recurrencia);
  const [responsable, setResponsable] = useState<Tarea['responsable']>(tarea.responsable);
  const [repeticion, setRepeticion] = useState<SeleccionRecurrencia>({ frecuencia: tarea.recurrencia?.frecuencia ?? 'NO_REPETIR' });
  const responsableId = responsable?.id;
  const [etiquetaIds, setEtiquetaIds] = useState<string[]>(tarea.etiquetas.map((e) => e.id));
  const [picker, setPicker] = useState<'estado' | 'prioridad' | null>(null);
  const [errorTitulo, setErrorTitulo] = useState<string | null>(null);
  const [guardadoVisible, setGuardadoVisible] = useState(false);

  useEffect(() => {
    if (!guardadoVisible) return;
    const t = setTimeout(() => setGuardadoVisible(false), 2500);
    return () => clearTimeout(t);
  }, [guardadoVisible]);

  const fechaInvalida = fechaLimite.trim() !== '' && entradaAIso(fechaLimite) === null;
  // Comparación contra el valor REAL del control, no contra ISO truncado/reformateado al enviar.
  const fechaOriginal = fechaBase.control;
  const fechaEditada = fechaLimite.trim() !== fechaOriginal;
  const recurrenciaPreparada = prepararRecurrencia(recurrenciaBase, repeticion,
    fechaEditada ? entradaAIso(fechaLimite) : fechaBase.iso, tarea.tareaPadreId != null);

  /** Solo los campos modificados viajan en el PATCH (contrato §4). */
  const cambios = useMemo<ActualizarTareaInput>(() => {
    const c: ActualizarTareaInput = {};
    const tituloLimpio = titulo.trim();
    if (tituloLimpio !== tarea.titulo) c.titulo = tituloLimpio;
    const descripcionLimpia = descripcion.trim();
    if (descripcion !== (tarea.descripcion ?? '')) {
      c.descripcion = descripcionLimpia === '' ? null : descripcionLimpia;
    }
    if (fechaLimite.trim() !== fechaOriginal) {
      c.fechaLimite = fechaLimite.trim() === '' ? null : entradaAIso(fechaLimite);
    }
    if (prioridad !== tarea.prioridad) c.prioridad = prioridad;
    if (responsableId !== (tarea.responsable?.id ?? undefined)) {
      c.responsableId = responsableId ?? null;
    }
    const actuales = [...etiquetaIds].sort().join(',');
    const originales = tarea.etiquetas
      .map((e) => e.id)
      .sort()
      .join(',');
    if (actuales !== originales) c.etiquetas = etiquetaIds;
    Object.assign(c, recurrenciaPreparada.campos);
    return c;
  }, [tarea, titulo, descripcion, fechaLimite, fechaOriginal, prioridad, responsableId, etiquetaIds, recurrenciaPreparada.campos]);

  const hayCambios = Object.keys(cambios).length > 0;
  const tituloValido = titulo.trim().length >= 1 && titulo.trim().length <= 200;
  const puedeGuardar = !bloqueado && hayCambios && tituloValido && !fechaInvalida && !recurrenciaPreparada.error;

  const invalidarRelacionadas = () => {
    void queryClient.invalidateQueries({ queryKey: ['tarea', tareaId] });
    void queryClient.invalidateQueries({ queryKey: ['tareas'] });
    void queryClient.invalidateQueries({ queryKey: ['progreso'] });
    void queryClient.invalidateQueries({ queryKey: ['proyectos'] });
    void queryClient.invalidateQueries({ queryKey: ['proyecto'] });
    void queryClient.invalidateQueries({ queryKey: ['bandeja-total'] });
  };

  const guardar = useMutation({
    retry: false,
    mutationFn: async (edicion: EdicionTarea) => {
      const actualizada = await actualizarTarea(edicion.tareaId, edicion.cambios);
      if (actualizada?.id !== edicion.tareaId || actualizada.proyectoId !== edicion.proyectoId) throw new Error('No se pudo verificar el guardado.');
      verificarRecurrenciaGuardada(edicion.cambios, actualizada);
      return actualizada;
    },
    onSuccess: (tareaActualizada, edicion) => {
      // TanStack puede usar callbacks nuevos: el destino siempre es el capturado al enviar.
      invalidarClaves(queryClient, clavesInvalidacionTrasEditarTarea(edicion));
      if (edicion.vigente() && edicion.tareaId === tareaId && edicion.proyectoId === tarea.proyectoId) {
        queryClient.setQueryData(['tarea', edicion.tareaId], (prev: TareaDetalle | undefined) => prev ? { ...prev, ...tareaActualizada, subtareasDetalle: prev.subtareasDetalle } : prev);
        if (tareaActualizada.fechaLimite !== undefined) {
          const control = tareaActualizada.fechaLimite ? isoAEntrada(tareaActualizada.fechaLimite) : '';
          setFechaBase({ iso: tareaActualizada.fechaLimite, control });
          setFechaLimite(control);
        }
        if (tareaActualizada.recurrencia !== undefined) {
          setRecurrenciaBase(tareaActualizada.recurrencia);
          setRepeticion({ frecuencia: tareaActualizada.recurrencia.frecuencia });
        }
        setGuardadoVisible(true);
      }
    },
    onError: (error, edicion) => {
      if (edicion.tareaId !== tareaId || edicion.proyectoId !== tarea.proyectoId || edicion.version !== getTokenVersion()) return;
      if (resultadoIncierto(error)) { setIncierto(true); return; }
      if (!edicion.vigente()) return;
      if (accesoDenegado(error)) setAccesoPerdido(true);
    },
    onSettled: (_data, _error, edicion) => edicion.terminar(),
  });

  const cambiarEstado = useMutation({
    retry: false,
    mutationFn: ({ estado, tareaId: id }: Omit<EdicionTarea, 'cambios'> & { estado: EstadoTarea }) => cambiarEstadoTarea(id, estado),
    onSuccess: (_tarea, op) => {
      invalidarClaves(queryClient, clavesInvalidacionTrasEditarTarea(op));
    },
    onError: (error, op) => {
      if (op.version !== getTokenVersion() || op.tareaId !== tareaId || op.proyectoId !== tarea.proyectoId) return;
      if (resultadoIncierto(error)) { setIncierto(true); return; }
      if (op.vigente() && accesoDenegado(error)) setAccesoPerdido(true);
    },
    onSettled: (_data, _error, op) => op.terminar(),
  });

  const cambiarEstadoSubtarea = useMutation({
    mutationFn: ({ id, estado }: { id: string; estado: EstadoTarea }) =>
      cambiarEstadoTarea(id, estado),
    onSuccess: invalidarRelacionadas,
  });

  const eliminarSubtarea = useMutation({
    mutationFn: (id: string) => eliminarTarea(id),
    onSuccess: invalidarRelacionadas,
  });

  const eliminar = useMutation({
    mutationFn: () => eliminarTarea(tareaId),
    onSuccess: () => {
      invalidarRelacionadas();
      navigation.goBack();
    },
  });

  const errorFlotante =
    guardar.error ??
    cambiarEstado.error ??
    cambiarEstadoSubtarea.error ??
    eliminarSubtarea.error ??
    eliminar.error ??
    null;

  const confirmarEliminar = () => {
    Alert.alert(
      'Eliminar tarea',
      'Se eliminará la tarea y sus subtareas. Esta acción no se puede deshacer.',
      [
        { text: 'Cancelar', style: 'cancel' },
        { text: 'Eliminar', style: 'destructive', onPress: () => eliminar.mutate() },
      ],
    );
  };

  const confirmarEliminarSubtarea = (id: string, subtitulo: string) => {
    Alert.alert('Eliminar subtarea', `«${subtitulo}» se eliminará.`, [
      { text: 'Cancelar', style: 'cancel' },
      { text: 'Eliminar', style: 'destructive', onPress: () => eliminarSubtarea.mutate(id) },
    ]);
  };

  const subtareas = tarea.subtareasDetalle ?? [];
  const esSubtarea = tarea.tareaPadreId != null;

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      className="flex-1 bg-background"
    >
      <ScreenHeader
        titulo="Detalle de tarea"
        subtitulo={proyecto?.nombre}
        derecha={
          tarea.vencida ? (
            <View className="rounded-full bg-[#FAE0DD] px-3 py-1.5">
              <Text className="text-[12px] font-bold text-[#8C2F28]">Vencida</Text>
            </View>
          ) : undefined
        }
      />

      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ padding: 20, paddingBottom: 48 }}
      >
        {puedePreguntar && !accesoPerdido && <Pressable accessibilityRole="button" accessibilityLabel="Preguntar sobre esta tarea" onPress={() => navigation.navigate('Chat', { vista: { tipo: 'TAREA', id: tareaId } })} className="mb-3 min-h-[48px] justify-center"><Text className="font-semibold text-primary">Preguntar al asistente</Text></Pressable>}
        {proyecto?.archivado ? (
          <View className="mb-4 flex-row items-center gap-2 rounded-xl border border-tertiary bg-[#FBF9EE] px-4 py-3">
            <Ionicons name="archive-outline" size={18} color={colors.text} />
            <Text className="flex-1 text-[13px] leading-5 text-text">
              Proyecto archivado: la tarea es de solo lectura.
            </Text>
          </View>
        ) : null}

        {/* Estado y fecha de finalización */}
        <View className="mb-4 flex-row flex-wrap items-center gap-2">
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Estado: ${ESTADO_ETIQUETA[tarea.estado]}. Tocar para cambiar.`}
            disabled={bloqueado}
            onPress={() => setPicker('estado')}
            className="flex-row items-center gap-1.5 rounded-full border border-primary bg-primary px-4 py-2 active:opacity-80"
          >
            <Ionicons name={ESTADO_ICON[tarea.estado]} size={16} color="#F7F8F5" />
            <Text className="text-[13px] font-semibold text-[#F7F8F5]">
              {ESTADO_ETIQUETA[tarea.estado]}
            </Text>
            <Ionicons name="chevron-down" size={13} color="#F7F8F5" />
          </Pressable>
          {tarea.estado === 'HECHA' && tarea.fechaFinalizacion ? (
            <Text className="text-[12px] text-text opacity-70">
              Completada el {formatFechaCorta(tarea.fechaFinalizacion)}
            </Text>
          ) : null}
        </View>

        {!esSubtarea && tarea.recurrencia ? <Text className="mb-3 text-[13px] text-text">Repetición guardada: {frecuenciasTarea[tarea.recurrencia.frecuencia]}</Text> : null}
        {!esSubtarea && tarea.proximaTareaId ? <ProximaTarea key={`${tareaId}:${tarea.proximaTareaId}`} tareaId={tarea.proximaTareaId} /> : null}

        {/* Formulario principal */}
        <View className="rounded-2xl border border-secondary bg-white px-5 py-5">
          <FormField
            label="Título"
            value={titulo}
            onChangeText={(t) => {
              setTitulo(t);
              setErrorTitulo(null);
              guardar.reset();
            }}
             editable={!bloqueado}
            maxLength={200}
            error={errorTitulo}
            placeholder="¿Qué hay que hacer?"
          />

          <FormField
            label="Descripción"
            value={descripcion}
            onChangeText={(t) => {
              setDescripcion(t);
              guardar.reset();
            }}
             editable={!bloqueado}
            multiline
            numberOfLines={5}
            textAlignVertical="top"
            placeholder="Detalles, contexto, enlaces…"
            style={{ minHeight: 120 }}
          />

          <Text className="mb-1.5 text-[13px] font-semibold text-text">Prioridad</Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Prioridad: ${PRIORIDAD_ETIQUETA[prioridad]}. Tocar para cambiar.`}
             disabled={bloqueado}
            onPress={() => setPicker('prioridad')}
            className="mb-4 min-h-[52px] flex-row items-center justify-between rounded-xl border border-[#D5DFD8] bg-white px-4 py-3 active:bg-secondary"
          >
            <PrioridadBadge prioridad={prioridad} />
            <Ionicons name="chevron-down" size={18} color="#8A968E" />
          </Pressable>

          <FechaLimiteField
            key={`${tareaId}:${tarea.proyectoId}`}
            value={fechaLimite}
            onChange={(value) => {
              setFechaLimite(value);
              guardar.reset();
            }}
            disabled={bloqueado}
          />
          {tarea.fechaLimite && <Text className="mb-3 text-[13px] text-text">Guardada: {formatFechaCorta(tarea.fechaLimite)}. Si no cambias el día, se conserva la hora.</Text>}
          {!esSubtarea ? <RecurrenciaField valor={repeticion} onChange={v => { setRepeticion(v); guardar.reset(); }}
            disabled={bloqueado} error={recurrenciaPreparada.error} /> : null}
          {fechaInvalida ? (
            <Text className="mb-3 text-[13px] leading-5 text-[#B3261E]">
              Usa el formato AAAA-MM-DD con una fecha válida (p. ej. 2026-12-01).
            </Text>
          ) : null}

          {proyecto ? <SelectorResponsableTarea key={`${tareaId}:${proyecto.espacioId}`} proyectoId={tarea.proyectoId}
            espacioId={proyecto.espacioId} valor={responsable} onSeleccionar={setResponsable} disabled={bloqueado} /> : null}

          {proyecto ? <SelectorEtiquetasTarea key={`${tareaId}:${proyecto.espacioId}`} proyectoId={tarea.proyectoId}
            espacioId={proyecto.espacioId} seleccionadas={etiquetaIds} actuales={tarea.etiquetas}
            onSeleccionar={setEtiquetaIds} disabled={bloqueado} onInicio={iniciarOperacion}
            onAccesoPerdido={() => setAccesoPerdido(true)} /> : null}
          {accesoPerdido ? <Text accessibilityLiveRegion="polite" className="mb-3 text-[#8C2F28]">Esta tarea ya no está disponible o no tienes acceso. Vuelve al proyecto y actualiza la lista.</Text> : null}
          {incierto ? <Text accessibilityLiveRegion="polite" className="mb-3 text-text">No se pudo confirmar el guardado. Vuelve al proyecto y actualiza la tarea antes de editarla otra vez. Tu borrador se conserva aquí.</Text> : null}

          {!soloLectura ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Guardar cambios"
              disabled={!puedeGuardar || guardar.isPending}
              onPress={() => {
                if (!tituloValido) {
                  setErrorTitulo('El título es obligatorio (máximo 200 caracteres).');
                  return;
                }
                if (!puedeGuardar) return;
                const vigenteContexto = contexto.capturar();
                const version = getTokenVersion();
                const vigente = () => version === getTokenVersion() && vigenteContexto();
                if (!vigente()) return;
                const terminar = iniciarOperacion();
                if (!terminar) return;
                guardar.mutate({
                  tareaId,
                  proyectoId: tarea.proyectoId,
                  // No asociar un proyecto anterior/en carga a la tarea actual.
                  espacioId: proyecto?.id === tarea.proyectoId ? proyecto.espacioId : undefined,
                  cambios,
                  version,
                  vigente,
                  terminar,
                });
              }}
              className={`min-h-[52px] flex-row items-center justify-center gap-2 rounded-2xl ${
                !puedeGuardar || guardar.isPending ? 'bg-[#3F6E5B] opacity-60' : 'bg-primary'
              }`}
            >
              {guardar.isPending ? (
                <ActivityIndicator color="#F7F8F5" />
              ) : (
                <>
                  <Ionicons name="checkmark" size={20} color="#F7F8F5" />
                  <Text className="text-[16px] font-semibold text-[#F7F8F5]">
                    Guardar cambios
                  </Text>
                </>
              )}
            </Pressable>
          ) : null}
        </View>

        {/* Subtareas (un solo nivel: no se muestran si esta tarea ya es subtarea) */}
        {!esSubtarea ? (
          <View className="mt-5 rounded-2xl border border-secondary bg-white px-5 py-5">
            <View className="flex-row items-center justify-between">
              <Text style={{ fontFamily: 'Georgia' }} className="text-[17px] text-primary">
                Subtareas
              </Text>
              <Text className="text-[12px] text-text opacity-60">
                {subtareas.length} {subtareas.length === 1 ? 'subtarea' : 'subtareas'}
              </Text>
            </View>

            {subtareas.length > 0 ? (
              <View className="mt-3">
                {subtareas.map((sub, indice) => {
                  const hecha = sub.estado === 'HECHA';
                  const esUltima = indice === subtareas.length - 1;
                  return (
                    <View
                      key={sub.id}
                      className={`flex-row items-center gap-3 py-3 ${
                        esUltima ? '' : 'border-b border-secondary'
                      }`}
                    >
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={`Estado: ${ESTADO_ETIQUETA[sub.estado]}. Tocar para cambiar.`}
                        hitSlop={8}
                        disabled={bloqueado}
                        onPress={() =>
                          cambiarEstadoSubtarea.mutate({
                            id: sub.id,
                            estado: ESTADO_SIGUIENTE[sub.estado],
                          })
                        }
                      >
                        <Ionicons
                          name={ESTADO_ICON[sub.estado]}
                          size={22}
                          color={hecha ? colors.primary : sub.vencida ? '#B3261E' : '#8A968E'}
                        />
                      </Pressable>
                      <Pressable accessibilityRole="button" accessibilityLabel={`Abrir subtarea ${sub.titulo}`}
                        onPress={() => navigation.push('TareaDetalle', { tareaId: sub.id })} className="flex-1">
                        <Text
                          numberOfLines={2}
                          className={`text-[14px] leading-5 ${
                            hecha ? 'text-text opacity-50' : 'text-text'
                          }`}
                          style={hecha ? { textDecorationLine: 'line-through' } : undefined}
                        >
                          {sub.titulo}
                        </Text>
                        <View className="mt-1 flex-row flex-wrap items-center gap-2">
                          <PrioridadBadge prioridad={sub.prioridad} />
                          {sub.vencida ? <Text className="rounded-full bg-[#FAE0DD] px-2 py-0.5 text-[11px] font-bold text-[#8C2F28]">Vencida</Text> : null}
                        </View>
                        {sub.fechaLimite ? (
                          <Text
                            className={`mt-0.5 text-[11px] ${
                              sub.vencida ? 'font-semibold text-[#B3261E]' : 'text-text opacity-60'
                            }`}
                          >
                            {formatFechaCorta(sub.fechaLimite)}
                          </Text>
                        ) : null}
                        {sub.responsable ? <Text className="mt-1 text-[12px] text-text">Responsable: {sub.responsable.nombre}</Text> : null}
                      </Pressable>
                      {!soloLectura ? (
                        <Pressable
                          accessibilityRole="button"
                           accessibilityLabel={`Eliminar subtarea ${sub.titulo}`}
                           disabled={bloqueado}
                          hitSlop={8}
                          onPress={() => confirmarEliminarSubtarea(sub.id, sub.titulo)}
                          className="h-10 w-10 items-center justify-center rounded-full active:bg-secondary"
                        >
                          <Ionicons name="trash-outline" size={19} color="#B3261E" />
                        </Pressable>
                      ) : null}
                    </View>
                  );
                })}
              </View>
            ) : (
              <Text className="mt-2 text-[13px] leading-5 text-text opacity-70">
                Aún no hay subtareas. Divide la tarea en pasos pequeños.
              </Text>
            )}

            {!soloLectura && proyecto ? <CrearSubtareaForm key={`${tareaId}:${tarea.proyectoId}:${proyecto.espacioId}`}
              tareaId={tareaId} proyectoId={tarea.proyectoId} espacioId={proyecto.espacioId} disabled={bloqueado}
              onInicio={iniciarOperacion} onAccesoPerdido={() => setAccesoPerdido(true)} /> : null}
          </View>
        ) : null}

        <ComentariosSection key={tareaId} tareaId={tareaId} soloLectura={soloLectura} />
        <AdjuntosSection key={`adjuntos:${tareaId}`} tareaId={tareaId} rolActual={rolActual} archivado={proyecto?.archivado === true} />
        <PrimaryButton titulo="Ver historial de la tarea" onPress={() => navigation.navigate('Historial', { tipo: 'tarea', id: tareaId })} />

        {puedeMover && !esSubtarea && proyecto ? <MoverTarea key={`${tareaId}:${tarea.proyectoId}`} tareaId={tareaId} proyectoId={tarea.proyectoId} espacioId={proyecto.espacioId} bloqueado={bloqueado || hayCambios || guardar.isPending || cambiarEstado.isPending || cambiarEstadoSubtarea.isPending || eliminarSubtarea.isPending || eliminar.isPending} /> : null}

        {/* Eliminar tarea */}
        {!soloLectura ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Eliminar tarea"
            disabled={bloqueado || eliminar.isPending}
            onPress={confirmarEliminar}
            className="mt-5 min-h-[52px] flex-row items-center justify-center gap-2 rounded-2xl border border-[#B3261E] active:bg-[#FAE8E6]"
          >
            {eliminar.isPending ? (
              <ActivityIndicator color="#B3261E" />
            ) : (
              <>
                <Ionicons name="trash-outline" size={20} color="#B3261E" />
                <Text className="text-[15px] font-semibold text-[#B3261E]">Eliminar tarea</Text>
              </>
            )}
          </Pressable>
        ) : null}
      </ScrollView>

      {/* Confirmación de guardado */}
      {guardadoVisible ? (
        <View className="absolute bottom-6 left-4 right-4 flex-row items-center gap-2 rounded-xl border border-primary bg-[#EAF3EE] px-4 py-3">
          <Ionicons name="checkmark-circle" size={20} color={colors.primary} />
          <Text className="text-[13px] font-semibold text-primary">Cambios guardados</Text>
        </View>
      ) : null}

      {/* Error flotante de cualquier mutación */}
      {errorFlotante ? (
        <View className="absolute bottom-6 left-4 right-4 rounded-xl border border-[#E5B8B3] bg-[#FAE8E6] px-4 py-3">
          <Text className="text-[13px] leading-5 text-[#8C2F28]">
            {mensajeDeError(errorFlotante)}
          </Text>
        </View>
      ) : null}

      {/* Selectores */}
      <PickerModal<EstadoTarea>
        visible={picker === 'estado'}
        titulo="Estado"
        opciones={[
          { valor: 'PENDIENTE', etiqueta: 'Pendiente' },
          { valor: 'EN_CURSO', etiqueta: 'En curso' },
          { valor: 'HECHA', etiqueta: 'Hecha' },
        ]}
        valor={tarea.estado}
        onSeleccionar={(estado) => {
          if (bloqueado || !estado || estado === tarea.estado) return;
          const vigente = contexto.capturar();
          if (!vigente()) return;
          const terminar = iniciarOperacion();
          if (terminar) cambiarEstado.mutate({ estado, terminar, vigente, tareaId, proyectoId: tarea.proyectoId,
            espacioId: proyecto?.espacioId, version: getTokenVersion() });
        }}
        onCerrar={() => setPicker(null)}
        mostrarLimpiar={false}
      />
      <PickerModal<PrioridadTarea>
        visible={picker === 'prioridad'}
        titulo="Prioridad"
        opciones={PRIORIDAD_ORDEN.map((p) => ({ valor: p, etiqueta: PRIORIDAD_ETIQUETA[p] }))}
        valor={prioridad}
        onSeleccionar={(p) => p && setPrioridad(p)}
        onCerrar={() => setPicker(null)}
        mostrarLimpiar={false}
      />
    </KeyboardAvoidingView>
  );
}
