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
  findNodeHandle,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { crearTarea, type CrearTareaInput } from '../api/tareas';
import { obtenerProyecto } from '../api/proyectos';
import { listarEtiquetasEspacio } from '../api/etiquetas';
import { mensajeDeError } from '../api/client';
import { colors } from '../theme/colors';
import type { RootStackParamList } from '../navigation/types';
import type { PrioridadTarea } from '../api/types';
import { ScreenHeader } from '../components/ScreenHeader';
import { FormField } from '../components/FormField';
import { FechaLimiteField } from '../components/FechaLimiteField';
import { PickerModal } from '../components/PickerModal';
import { PrimaryButton } from '../components/PrimaryButton';
import { ErrorBanner } from '../components/ErrorBanner';
import { PrioridadBadge, PRIORIDAD_ORDEN } from '../components/PrioridadBadge';
import { entradaAIso } from '../lib/fechaEntrada';
import {
  accesoDenegado,
  clavesInvalidacionTrasCrearTarea,
  construirCrearTareaInput,
  crearGuardaEnvio,
  MENSAJE_ACCESO_PROYECTO,
  mensajeErrorEscritura,
  planCacheEliminarProyecto,
  resultadoIncierto,
  validarTituloTarea,
} from '../lib/accionesProyecto';
import { eliminarClaves, invalidarClaves } from '../lib/cacheTareas';
import { useGuardaContexto } from '../lib/useGuardaContexto';

type Ruta = RouteProp<RootStackParamList, 'CrearTarea'>;
type Nav = NativeStackNavigationProp<RootStackParamList>;

const PRIORIDAD_ETIQUETA: Record<PrioridadTarea, string> = {
  BAJA: 'Baja',
  MEDIA: 'Media',
  ALTA: 'Alta',
  URGENTE: 'Urgente',
};

/**
 * Alta contextual de tarea en un proyecto (RF-09/RF-12). El `proyectoId` es
 * obligatorio en la ruta: nunca cae en la Bandeja. Solo el título es
 * obligatorio; `PENDIENTE` y `MEDIA` los aplica el backend.
 */
export function CrearTareaScreen() {
  const route = useRoute<Ruta>();
  const { proyectoId } = route.params;
  const navigation = useNavigation<Nav>();
  const queryClient = useQueryClient();
  const tituloRef = useRef<ComponentRef<typeof TextInput>>(null);
  const descripcionRef = useRef<ComponentRef<typeof TextInput>>(null);
  const prioridadRef = useRef<ComponentRef<typeof View>>(null);
  const responsableRef = useRef<ComponentRef<typeof View>>(null);
  const [guardaEnvio, setGuardaEnvio] = useState(crearGuardaEnvio);

  const proyectoQuery = useQuery({
    queryKey: ['proyecto', proyectoId],
    queryFn: () => obtenerProyecto(proyectoId),
  });
  const proyecto = proyectoQuery.data ?? null;
  const espacioId = proyecto?.espacioId;

  /** El proyecto es el contexto de la intención: otro proyecto no hereda callbacks. */
  const guardaContexto = useGuardaContexto(proyectoId);

  const etiquetasQuery = useQuery({
    queryKey: ['etiquetas', espacioId],
    enabled: !!espacioId,
    queryFn: () => listarEtiquetasEspacio(espacioId!),
  });
  const etiquetas = etiquetasQuery.data?.datos ?? [];

  const [titulo, setTitulo] = useState('');
  const [descripcion, setDescripcion] = useState('');
  const [prioridad, setPrioridad] = useState<PrioridadTarea>('MEDIA');
  const [responsableId, setResponsableId] = useState<string | undefined>();
  const [fechaLimite, setFechaLimite] = useState('');
  const [etiquetaIds, setEtiquetaIds] = useState<string[]>([]);
  const [picker, setPicker] = useState<'prioridad' | 'responsable' | null>(null);
  const [tocadoTitulo, setTocadoTitulo] = useState(false);
  const [resultadoSinConfirmar, setResultadoSinConfirmar] = useState(false);
  const [accesoPerdido, setAccesoPerdido] = useState(false);

  const archivado = proyecto?.archivado === true;

  // 403/404 del propio proyecto también retiran el formulario: los datos en
  // caché de una consulta denegada no pueden habilitar acciones.
  const sinAcceso = accesoPerdido || (proyectoQuery.isError && accesoDenegado(proyectoQuery.error));

  /**
   * Pérdida de acceso conocida (403/404): retirar las cachés del proyecto y
   * refrescar permisos. La caché se reconcilia siempre; el estado de la
    * pantalla, solo si la intención sigue vigente. No se navega automáticamente.
   */
  const reconciliarAccesoPerdido = (id: string, espacio: string | undefined, vigente: () => boolean) => {
    const plan = planCacheEliminarProyecto(id);
    eliminarClaves(queryClient, plan.eliminar);
    invalidarClaves(queryClient, plan.invalidar);
    void queryClient.invalidateQueries({ queryKey: ['espacios'] });
    if (espacio) void queryClient.invalidateQueries({ queryKey: ['espacio', espacio] });
    if (!vigente()) return;
    setAccesoPerdido(true);
    setTitulo('');
    setDescripcion('');
    setResponsableId(undefined);
    setEtiquetaIds([]);
    setPicker(null);
  };

  // Un cambio de parámetros descarta el borrador antes de mostrar otro destino.
  const [proyectoAnterior, setProyectoAnterior] = useState(proyectoId);
  if (proyectoAnterior !== proyectoId) {
    setProyectoAnterior(proyectoId);
    setGuardaEnvio(crearGuardaEnvio());
    setTitulo('');
    setDescripcion('');
    setPrioridad('MEDIA');
    setResponsableId(undefined);
    setFechaLimite('');
    setEtiquetaIds([]);
    setPicker(null);
    setTocadoTitulo(false);
    setResultadoSinConfirmar(false);
    setAccesoPerdido(false);
  }

  if (proyectoQuery.isError && accesoDenegado(proyectoQuery.error) && !accesoPerdido) {
    setAccesoPerdido(true);
    setTitulo('');
    setDescripcion('');
    setPicker(null);
  }

  useEffect(() => {
    if (!proyectoQuery.isError || !accesoDenegado(proyectoQuery.error)) return;
    const plan = planCacheEliminarProyecto(proyectoId);
    eliminarClaves(queryClient, plan.eliminar);
    invalidarClaves(queryClient, plan.invalidar);
    void queryClient.invalidateQueries({ queryKey: ['espacios'] });
  }, [proyectoQuery.isError, proyectoQuery.error, proyectoId, queryClient]);

  useEffect(() => {
    if (!proyecto || archivado) return;
    const t = setTimeout(() => tituloRef.current?.focus(), 150);
    return () => clearTimeout(t);
  }, [proyecto, archivado]);

  const crear = useMutation({
    mutationFn: ({ proyectoId, input }: { proyectoId: string; input: CrearTareaInput; espacioId?: string; vigente: () => boolean }) => crearTarea(proyectoId, input),
    onSuccess: (tarea, operacion) => {
      // El backend ya creó la tarea: la caché se refresca aunque la pantalla
      // ya no esté vigente.
      invalidarClaves(queryClient, clavesInvalidacionTrasCrearTarea(operacion.proyectoId));
      // Un callback tardío no navega ni anuncia desde otra pantalla/contexto.
      if (!operacion.vigente()) return;
      AccessibilityInfo.announceForAccessibility?.('Tarea creada');
      // Sustituye el formulario: al volver se regresa al proyecto y la tarea
      // creada queda abierta para añadir subtareas.
      navigation.replace('TareaDetalle', { tareaId: tarea.id });
    },
    onError: (error, operacion) => {
      if (accesoDenegado(error)) {
        reconciliarAccesoPerdido(operacion.proyectoId, operacion.espacioId, operacion.vigente);
        return;
      }
      if (!operacion.vigente()) return;
      guardaEnvio.liberar();
      setResultadoSinConfirmar(resultadoIncierto(error));
    },
  });
  const { reset: resetCrear } = crear;
  useEffect(() => resetCrear(), [proyectoId, resetCrear]);

  const fechaTexto = fechaLimite.trim();
  const fechaInvalida = fechaTexto !== '' && entradaAIso(fechaTexto) === null;
  const errorTitulo = tocadoTitulo ? validarTituloTarea(titulo) : null;
  // Crear exige un proyecto resuelto en una consulta válida: ni caché de una
  // consulta denegada ni acceso perdido habilitan el envío.
  const puedeCrear =
    !!proyecto &&
    !archivado &&
    proyectoQuery.isSuccess &&
    !proyectoQuery.isError &&
    !sinAcceso &&
    validarTituloTarea(titulo) === null &&
    !fechaInvalida &&
    !resultadoSinConfirmar;

  const miembros = proyecto?.miembros ?? [];
  const responsable = miembros.find((m) => m.id === responsableId);

  const toggleEtiqueta = (id: string) => {
    setEtiquetaIds((prev) => (prev.includes(id) ? prev.filter((e) => e !== id) : [...prev, id]));
  };

  /**
   * Al cerrar un selector se devuelve el foco accesible al control de origen:
   * sin gesto adicional y sin depender de la posición del modal.
   */
  const cerrarPicker = () => {
    const origen = picker;
    setPicker(null);
    if (!origen) return;
    const ref = origen === 'prioridad' ? prioridadRef : responsableRef;
    setTimeout(() => {
      const nodo = findNodeHandle(ref.current);
      if (nodo != null) AccessibilityInfo.setAccessibilityFocus(nodo);
    }, 150);
  };

  const enviar = () => {
    if (!puedeCrear) return;
    const { input } = construirCrearTareaInput({
      titulo,
      descripcion,
      prioridad,
      responsableId,
      fechaLimite,
      etiquetaIds,
    });
    if (!input) return;
    guardaEnvio.intentar(() => crear.mutate({ proyectoId, input, espacioId, vigente: guardaContexto.capturar() }));
  };

  if (proyectoQuery.isLoading) {
    return (
      <View className="flex-1 bg-background">
        <ScreenHeader titulo="Nueva tarea" />
        <View className="flex-1 items-center justify-center">
          <ActivityIndicator size="large" color={colors.primary} />
          <Text className="mt-3 text-[14px] text-text">Cargando proyecto…</Text>
        </View>
      </View>
    );
  }

  if (sinAcceso) {
    return (
      <View className="flex-1 bg-background">
        <ScreenHeader titulo="Nueva tarea" />
        <View className="flex-1 justify-center px-5">
          <View
            testID="crear-tarea-acceso-perdido"
            accessibilityLiveRegion="polite"
            className="rounded-2xl border border-[#E5B8B3] bg-[#FAE8E6] px-5 py-5"
          >
            <Text className="text-[14px] leading-5 text-[#8C2F28]">
              {MENSAJE_ACCESO_PROYECTO}
            </Text>
            <Text className="mt-2 text-[13px] leading-5 text-[#8C2F28]">
              No puedes crear tareas aquí. Vuelve a un destino seguro y actualiza la lista.
            </Text>
            {/* Salida manual: no se navega automáticamente tras perder el acceso. */}
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Volver"
               onPress={() => navigation.navigate('Principal', { screen: 'Inicio' })}
              className="mt-4 min-h-[48px] items-center justify-center rounded-xl border border-[#8C2F28] px-5"
            >
              <Text className="text-[15px] font-semibold text-[#8C2F28]">Volver</Text>
            </Pressable>
          </View>
        </View>
      </View>
    );
  }

  if (proyectoQuery.isError || !proyecto) {
    return (
      <View className="flex-1 bg-background">
        <ScreenHeader titulo="Nueva tarea" />
        <View className="flex-1 justify-center px-5">
          <View className="rounded-2xl border border-[#E5B8B3] bg-[#FAE8E6] px-5 py-5">
            <Text className="text-[14px] leading-5 text-[#8C2F28]">
              {proyectoQuery.isError
                ? `No pudimos cargar el proyecto. ${mensajeDeError(proyectoQuery.error)}`
                : 'Este proyecto ya no está disponible o no tienes acceso.'}
            </Text>
            {proyectoQuery.isError ? (
              <Pressable
                accessibilityRole="button"
                onPress={() => void proyectoQuery.refetch()}
                className="mt-3 self-start rounded-full border border-[#8C2F28] px-4 py-2"
              >
                <Text className="text-[13px] font-semibold text-[#8C2F28]">Reintentar</Text>
              </Pressable>
            ) : null}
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
      <ScreenHeader titulo="Nueva tarea" subtitulo={`Proyecto: ${proyecto.nombre}`} />

      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ padding: 20, paddingBottom: 48 }}
      >
        {archivado ? (
          <View className="mb-4 flex-row items-center gap-2 rounded-xl border border-tertiary bg-[#FBF9EE] px-4 py-3">
            <Ionicons name="archive-outline" size={18} color={colors.text} />
            <Text className="flex-1 text-[13px] leading-5 text-text">
              Proyecto archivado: solo lectura. No se pueden crear tareas aquí.
            </Text>
          </View>
        ) : null}

        <View className="mb-5 flex-row items-center gap-3 rounded-2xl border border-secondary bg-white px-4 py-3">
          <View className="h-10 w-10 items-center justify-center rounded-xl bg-secondary">
            <Ionicons name="folder-open-outline" size={20} color={colors.primary} />
          </View>
          <Text className="flex-1 text-[13px] leading-5 text-text opacity-80">
            {proyecto.esBandejaDeEntrada
              ? `Se guardará en la Bandeja de entrada «${proyecto.nombre}».`
              : `Se guardará en el proyecto «${proyecto.nombre}», no en la Bandeja.`}
          </Text>
        </View>

        {archivado ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Volver al proyecto"
            onPress={() => navigation.goBack()}
            className="min-h-[52px] items-center justify-center rounded-xl border border-primary px-5"
          >
            <Text className="text-[15px] font-semibold text-primary">Volver al proyecto</Text>
          </Pressable>
        ) : (
          <>
            <FormField
              ref={tituloRef}
              label="Título"
              testID="tarea-crear-titulo"
              accessibilityLabel="Título de la tarea"
              value={titulo}
              onChangeText={setTitulo}
              onBlur={() => setTocadoTitulo(true)}
              placeholder="p. ej. Preparar informe mensual"
              placeholderTextColor="#8A968E"
              maxLength={200}
              returnKeyType="next"
              blurOnSubmit={false}
              // «Siguiente» del teclado avanza el foco real a Descripción.
              onSubmitEditing={() => descripcionRef.current?.focus()}
              error={errorTitulo}
            />

            <FormField
              ref={descripcionRef}
              label="Descripción (opcional)"
              accessibilityLabel="Descripción de la tarea"
              value={descripcion}
              onChangeText={setDescripcion}
              placeholder="Detalles que ayuden a completarla"
              placeholderTextColor="#8A968E"
              multiline
              style={{ minHeight: 96, textAlignVertical: 'top' }}
            />

            <Text className="mb-1.5 text-[13px] font-semibold text-text">Prioridad</Text>
            <Pressable
              ref={prioridadRef}
              accessibilityRole="button"
              accessibilityLabel={`Prioridad: ${PRIORIDAD_ETIQUETA[prioridad]}`}
              onPress={() => setPicker('prioridad')}
              className="mb-4 min-h-[52px] flex-row items-center justify-between rounded-xl border border-[#D5DFD8] bg-white px-4 py-3 active:bg-secondary"
            >
              <PrioridadBadge prioridad={prioridad} />
              <Ionicons name="chevron-down" size={18} color="#8A968E" />
            </Pressable>

            <Text className="mb-1.5 text-[13px] font-semibold text-text">Responsable</Text>
            <Pressable
              ref={responsableRef}
              accessibilityRole="button"
              accessibilityLabel={`Responsable: ${responsable?.nombre ?? 'sin asignar'}`}
              onPress={() => setPicker('responsable')}
              className="mb-4 min-h-[52px] flex-row items-center justify-between rounded-xl border border-[#D5DFD8] bg-white px-4 py-3 active:bg-secondary"
            >
              {responsable ? (
                <View className="flex-1 pr-3">
                  <Text className="text-[15px] text-text">{responsable.nombre}</Text>
                  <Text className="text-[12px] text-text opacity-60">{responsable.email}</Text>
                </View>
              ) : (
                <Text className="flex-1 text-[15px] text-text opacity-60">Sin asignar</Text>
              )}
              <Ionicons name="chevron-down" size={18} color="#8A968E" />
            </Pressable>

            <FechaLimiteField
              key={proyectoId}
              value={fechaLimite}
              onChange={setFechaLimite}
              disabled={crear.isPending || resultadoSinConfirmar || sinAcceso || archivado}
            />

            <Text className="mb-1.5 text-[13px] font-semibold text-text">Etiquetas (opcional)</Text>
            {etiquetasQuery.isLoading ? (
              <ActivityIndicator className="mb-4 self-start" color={colors.primary} />
            ) : etiquetasQuery.isError ? (
              <View className="mb-4">
                <Text className="text-[13px] leading-5 text-[#8C2F28]">
                  No pudimos cargar las etiquetas. {mensajeDeError(etiquetasQuery.error)}
                </Text>
                <Pressable
                  accessibilityRole="button"
                  onPress={() => void etiquetasQuery.refetch()}
                  className="mt-2 self-start rounded-full border border-[#8C2F28] px-4 py-2"
                >
                  <Text className="text-[13px] font-semibold text-[#8C2F28]">Reintentar</Text>
                </Pressable>
              </View>
            ) : etiquetas.length === 0 ? (
              <Text className="mb-4 text-[13px] text-text opacity-60">
                Este espacio aún no tiene etiquetas.
              </Text>
            ) : (
              <View className="mb-4 flex-row flex-wrap gap-2">
                {etiquetas.map((etiqueta) => {
                  const seleccionada = etiquetaIds.includes(etiqueta.id);
                  return (
                    <Pressable
                      key={etiqueta.id}
                      accessibilityRole="button"
                      accessibilityState={{ selected: seleccionada }}
                      accessibilityLabel={`Etiqueta ${etiqueta.nombre}`}
                      onPress={() => toggleEtiqueta(etiqueta.id)}
                      className={`min-h-[48px] flex-row items-center gap-1.5 rounded-full border px-3 py-2 ${
                        seleccionada ? 'border-primary bg-primary' : 'border-secondary bg-white'
                      }`}
                    >
                      <View
                        className="h-2.5 w-2.5 rounded-full"
                        style={{ backgroundColor: etiqueta.color }}
                      />
                      <Text
                        className={`text-[13px] font-semibold ${
                          seleccionada ? 'text-[#F7F8F5]' : 'text-text'
                        }`}
                      >
                        {etiqueta.nombre}
                      </Text>
                      {seleccionada ? (
                        <Ionicons name="checkmark" size={13} color="#F7F8F5" />
                      ) : null}
                    </Pressable>
                  );
                })}
              </View>
            )}

            <ErrorBanner
              mensaje={crear.isError ? mensajeErrorEscritura(crear.error, mensajeDeError(crear.error)) : null}
            />
            {resultadoSinConfirmar ? (
              <Text className="mb-4 text-[13px] leading-5 text-text opacity-80">
                Vuelve al proyecto y actualiza la lista para comprobar si la tarea se creó antes de
                intentarlo otra vez.
              </Text>
            ) : null}

            <PrimaryButton
              titulo={crear.isPending ? 'Creando…' : 'Crear tarea'}
              onPress={enviar}
              cargando={crear.isPending}
              deshabilitado={!puedeCrear}
              testID="tarea-crear-guardar"
            />
          </>
        )}
      </ScrollView>

      <PickerModal<PrioridadTarea>
        visible={picker === 'prioridad'}
        titulo="Prioridad"
        opciones={PRIORIDAD_ORDEN.map((p) => ({ valor: p, etiqueta: PRIORIDAD_ETIQUETA[p] }))}
        valor={prioridad}
        onSeleccionar={(valor) => valor && setPrioridad(valor)}
        onCerrar={cerrarPicker}
        mostrarLimpiar={false}
        limpiarEtiqueta="Media"
      />
      <PickerModal<string>
        visible={picker === 'responsable'}
        titulo="Responsable"
        opciones={miembros.map((m) => ({ valor: m.id, etiqueta: m.nombre, detalle: m.email }))}
        valor={responsableId}
        onSeleccionar={setResponsableId}
        onCerrar={cerrarPicker}
        limpiarEtiqueta="Sin asignar"
      />
    </KeyboardAvoidingView>
  );
}
