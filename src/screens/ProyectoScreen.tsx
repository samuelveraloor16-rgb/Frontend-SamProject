import { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Pressable,
  RefreshControl,
  Text,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { eliminarProyecto, obtenerProgreso, obtenerProyecto } from '../api/proyectos';
import { obtenerEspacio } from '../api/espacios';
import { cambiarEstadoTarea, listarTareasProyecto } from '../api/tareas';
import { mensajeDeError } from '../api/client';
import { colors } from '../theme/colors';
import type { RootStackParamList } from '../navigation/types';
import { ScreenHeader } from '../components/ScreenHeader';
import { ProgresoBar } from '../components/ProgresoBar';
import { TareaGrupo, SubtareasSinPadre } from '../components/TareaGrupo';
import { organizarTareas } from '../lib/jerarquiaTareas';
import { PrimaryButton } from '../components/PrimaryButton';
import { EmptyState } from '../components/EmptyState';
import type { EstadoTarea } from '../api/types';
import {
  accesoDenegado,
  crearGuardaEnvio,
  MENSAJE_ACCESO_PROYECTO,
  mensajeEliminacionProyecto,
  mensajeErrorEscritura,
  planCacheEliminarProyecto,
  puedeEliminarProyecto,
  resultadoIncierto,
} from '../lib/accionesProyecto';
import { eliminarClaves, invalidarClaves } from '../lib/cacheTareas';
import { useGuardaContexto } from '../lib/useGuardaContexto';
import { GestionProyecto } from '../components/GestionProyecto';
import { FichaProyecto } from '../components/FichaProyecto';

type Nav = NativeStackNavigationProp<RootStackParamList>;
type Ruta = RouteProp<RootStackParamList, 'Proyecto'>;

/**
 * Detalle de proyecto (RF-11 + RF-09/RF-12): progreso y vencidas calculados por
 * el backend, alta contextual de tareas (nunca en la Bandeja) y eliminación
 * solo para ADMINISTRADOR confirmado de un proyecto que no sea la Bandeja.
 */
export function ProyectoScreen() {
  const route = useRoute<Ruta>();
  const { proyectoId } = route.params;
  const navigation = useNavigation<Nav>();
  const queryClient = useQueryClient();
  const [guardaBorrado, setGuardaBorrado] = useState(crearGuardaEnvio);
  /** El proyecto es el contexto de la intención: otro proyecto no hereda callbacks. */
  const guardaContexto = useGuardaContexto(proyectoId);

  const proyectoQuery = useQuery({
    queryKey: ['proyecto', proyectoId],
    queryFn: () => obtenerProyecto(proyectoId),
  });
  const progresoQuery = useQuery({
    queryKey: ['progreso', proyectoId],
    queryFn: () => obtenerProgreso(proyectoId),
  });
  const tareasQuery = useQuery({
    queryKey: ['tareas', `proyecto:${proyectoId}`, { paginaProyecto: true }],
    queryFn: () => listarTareasProyecto(proyectoId, { pageSize: 30 }),
  });

  const proyecto = proyectoQuery.data ?? null;
  // Espacio del proyecto: rol real para el gate de borrado y bandera del asistente.
  // NO acredita acceso al chat por sí solo.
  const espacioQuery = useQuery({
    queryKey: ['espacio', proyecto?.espacioId],
    queryFn: () => obtenerEspacio(proyecto!.espacioId),
    enabled: !!proyecto?.espacioId,
    staleTime: 0,
  });

  const [permisoDenegado, setPermisoDenegado] = useState(false);
  const [borradoIncierto, setBorradoIncierto] = useState(false);
  const [accesoPerdido, setAccesoPerdido] = useState(false);

  const eliminar = useMutation({
    mutationFn: ({ proyectoId }: { proyectoId: string; espacioId?: string; vigente: () => boolean }) => eliminarProyecto(proyectoId),
    onSuccess: (_resultado, operacion) => {
      // Solo un 204 llega aquí: retirar cachés del proyecto y refrescar contadores.
      const plan = planCacheEliminarProyecto(operacion.proyectoId);
      eliminarClaves(queryClient, plan.eliminar);
      invalidarClaves(queryClient, plan.invalidar);
      // Un callback tardío no navega desde otra pantalla/contexto.
      if (!operacion.vigente()) return;
      navigation.goBack();
    },
    onError: (error, operacion) => {
      const statusCode = (error as { statusCode?: unknown } | null)?.statusCode;
      if (statusCode === 403) {
        // El backend es autoritativo aunque el rol local dijera otra cosa.
        void queryClient.invalidateQueries({ queryKey: ['espacios'] });
        if (operacion.espacioId) void queryClient.invalidateQueries({ queryKey: ['espacio', operacion.espacioId] });
        if (!operacion.vigente()) return;
        setPermisoDenegado(true);
        return;
      }
      if (statusCode === 404) {
        // Inexistente O inaccesible: no se atribuye un borrado confirmado.
        const plan = planCacheEliminarProyecto(operacion.proyectoId);
        eliminarClaves(queryClient, plan.eliminar);
        invalidarClaves(queryClient, plan.invalidar);
        if (!operacion.vigente()) return;
        setAccesoPerdido(true);
        return;
      }
      if (!operacion.vigente()) return;
      guardaBorrado.liberar();
      if (resultadoIncierto(error)) setBorradoIncierto(true);
    },
  });

  const cambiarEstado = useMutation({
    mutationFn: ({ id, estado }: { id: string; estado: EstadoTarea }) =>
      cambiarEstadoTarea(id, estado),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['tareas'] });
      void queryClient.invalidateQueries({ queryKey: ['progreso', proyectoId] });
      void queryClient.invalidateQueries({ queryKey: ['proyecto', proyectoId] });
      void queryClient.invalidateQueries({ queryKey: ['proyectos'] });
      void queryClient.invalidateQueries({ queryKey: ['proyecto-bandeja'] });
      void queryClient.invalidateQueries({ queryKey: ['bandeja-total'] });
      void queryClient.invalidateQueries({ queryKey: ['calendario'] });
    },
  });

  const progreso = progresoQuery.data ?? null;
  const tareas = tareasQuery.data?.datos ?? [];
  const jerarquia = organizarTareas(tareas);
  const refrescando =
    proyectoQuery.isRefetching || progresoQuery.isRefetching || tareasQuery.isRefetching;

  const archivado = proyecto?.archivado === true;
  // 403/404 de la consulta del proyecto: los datos en caché no habilitan alta
  // ni borrado. Una caída de red no revoca el acceso.
  const denegacionLectura = [proyectoQuery, espacioQuery, tareasQuery, progresoQuery]
    .some((consulta) => consulta.isError && accesoDenegado(consulta.error));
  const sinAcceso = accesoPerdido || denegacionLectura;
  const puedeCrear =
    !!proyecto && proyectoQuery.isSuccess && !proyectoQuery.isError && !archivado && !sinAcceso;
  const puedeEliminar =
    !sinAcceso &&
    proyectoQuery.isSuccess &&
    !proyectoQuery.isError &&
    espacioQuery.isSuccess &&
    !permisoDenegado &&
    !borradoIncierto &&
    puedeEliminarProyecto({
      miRol: espacioQuery.data?.miRol,
      esBandejaDeEntrada: proyecto?.esBandejaDeEntrada,
    });

  const { reset: resetEliminar } = eliminar;
  const [proyectoAnterior, setProyectoAnterior] = useState(proyectoId);
  if (proyectoAnterior !== proyectoId) {
    setProyectoAnterior(proyectoId);
    setGuardaBorrado(crearGuardaEnvio());
    setPermisoDenegado(false);
    setBorradoIncierto(false);
    setAccesoPerdido(false);
  }
  if (denegacionLectura && !accesoPerdido) setAccesoPerdido(true);
  useEffect(() => resetEliminar(), [proyectoId, resetEliminar]);

  // Acceso perdido conocido: retirar las cachés del proyecto afectado.
  useEffect(() => {
    if (!denegacionLectura) return;
    const plan = planCacheEliminarProyecto(proyectoId);
    eliminarClaves(queryClient, plan.eliminar);
    invalidarClaves(queryClient, plan.invalidar);
  }, [denegacionLectura, proyectoId, queryClient]);

  const refrescar = () => {
    void proyectoQuery.refetch();
    void progresoQuery.refetch();
    void tareasQuery.refetch();
    if (proyecto?.espacioId) void espacioQuery.refetch();
  };

  const irANuevaTarea = () => {
    if (!puedeCrear) return;
    navigation.navigate('CrearTarea', { proyectoId });
  };

  const confirmarEliminar = () => {
    if (!proyecto || eliminar.isPending || !puedeEliminar) return;
    const operacion = { proyectoId, espacioId: proyecto.espacioId, vigente: guardaContexto.capturar() };
    Alert.alert('¿Eliminar proyecto?', mensajeEliminacionProyecto(proyecto.nombre), [
      { text: 'Cancelar', style: 'cancel' },
      {
        text: 'Eliminar proyecto',
        style: 'destructive',
        // Guarda sincrónica: un segundo toque no repite el DELETE.
        onPress: () => {
          if (!operacion.vigente()) return;
          guardaBorrado.intentar(() => eliminar.mutate(operacion));
        },
      },
    ]);
  };

  const errorBorrado = eliminar.isError
    ? mensajeErrorEscritura(eliminar.error, mensajeDeError(eliminar.error))
    : null;

  if (sinAcceso) {
    // Sin contenido cacheado: solo mensaje persistente y salida manual.
    return (
      <View className="flex-1 bg-background">
        <ScreenHeader titulo="Proyecto" />
        <View className="flex-1 justify-center px-5">
          <View
            testID="proyecto-acceso-perdido"
            accessibilityLiveRegion="polite"
            className="rounded-2xl border border-[#E5B8B3] bg-[#FAE8E6] px-5 py-5"
          >
            <Text className="text-[14px] leading-5 text-[#8C2F28]">
              {MENSAJE_ACCESO_PROYECTO}
            </Text>
            <Text className="mt-2 text-[13px] leading-5 text-[#8C2F28]">
              Vuelve a un destino seguro y actualiza la lista de proyectos.
            </Text>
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

  return (
    <View className="flex-1 bg-background">
      <ScreenHeader
        titulo={proyecto?.nombre ?? 'Proyecto'}
        subtitulo={archivado ? 'Archivado · solo lectura' : undefined}
        derecha={
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Ver tablero Kanban"
            hitSlop={8}
            onPress={() => navigation.navigate('Kanban', { proyectoId })}
            className="flex-row items-center gap-1.5 rounded-full border border-primary px-3 py-2 active:bg-secondary"
          >
            <Ionicons name="grid-outline" size={18} color={colors.primary} />
            <Text className="text-[13px] font-semibold text-primary">Kanban</Text>
          </Pressable>
        }
      />

      <FlatList
        data={jerarquia.grupos}
        keyExtractor={(grupo) => grupo.padre.id}
        contentContainerStyle={{ padding: 20, paddingBottom: 120 }}
        refreshControl={
          <RefreshControl
            refreshing={refrescando}
            onRefresh={refrescar}
            tintColor={colors.primary}
            colors={[colors.primary]}
          />
        }
        ListHeaderComponent={
          <>
            {proyecto && proyectoQuery.isSuccess && !proyectoQuery.isError && !sinAcceso ? <FichaProyecto proyecto={proyecto} /> : null}
            {proyecto && proyectoQuery.isSuccess && !proyectoQuery.isError && !sinAcceso ? <GestionProyecto key={proyecto.id} proyecto={proyecto} /> : null}
            {/* Alta contextual: visible al inicio del cuerpo, sin buscar un FAB. */}
            {!archivado ? (
              <View className="mb-5">
                <PrimaryButton
                  titulo="Nueva tarea"
                  onPress={irANuevaTarea}
                  deshabilitado={!puedeCrear}
                  testID="proyecto-nueva-tarea"
                />
                <Text className="mt-1.5 text-[12px] leading-4 text-text opacity-60">
                  {proyecto
                    ? proyecto.esBandejaDeEntrada
                      ? `Se guardará en la Bandeja de entrada «${proyecto.nombre}».`
                      : `Se guardará en «${proyecto.nombre}», no en la Bandeja.`
                    : 'Cargando proyecto…'}
                </Text>
              </View>
            ) : null}

            {proyectoQuery.isError ? (
              <View className="mb-4 rounded-xl border border-[#E5B8B3] bg-[#FAE8E6] px-4 py-3">
                <Text className="text-[13px] leading-5 text-[#8C2F28]">
                  No pudimos cargar el proyecto. {mensajeDeError(proyectoQuery.error)}
                </Text>
                <Pressable
                  accessibilityRole="button"
                  onPress={() => void proyectoQuery.refetch()}
                  className="mt-2 self-start rounded-full border border-[#8C2F28] px-4 py-2"
                >
                  <Text className="text-[13px] font-semibold text-[#8C2F28]">Reintentar</Text>
                </Pressable>
              </View>
            ) : null}

            {proyecto && espacioQuery.isSuccess && espacioQuery.isFetchedAfterMount && !espacioQuery.isFetching && espacioQuery.data.asistenteActivo === true && (
              <Pressable accessibilityRole="button" accessibilityLabel="Preguntar sobre este proyecto"
                onPress={() => navigation.navigate('Chat', { vista: { tipo: 'PROYECTO', id: proyectoId } })}
                style={{ minHeight: 48, padding: 12, marginBottom: 16, borderWidth: 1, borderColor: colors.primary, borderRadius: 8 }}>
                <Text style={{ color: colors.primary, fontSize: 16, fontWeight: '600' }}>Preguntar</Text>
              </Pressable>
            )}
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Ver panel del proyecto"
              onPress={() => navigation.navigate('PanelProyecto', { proyectoId })}
              style={{ minHeight: 48, justifyContent: 'center', padding: 12, marginBottom: 16, borderWidth: 1, borderColor: colors.primary, borderRadius: 12 }}
            >
              <Text style={{ color: colors.primary, fontSize: 16, fontWeight: '600' }}>Ver panel del proyecto</Text>
            </Pressable>
            <PrimaryButton titulo="Ver historial del proyecto" onPress={() => navigation.navigate('Historial', { tipo: 'proyecto', id: proyectoId })} />
            {archivado ? (
              <View className="mb-4 flex-row items-center gap-2 rounded-xl border border-tertiary bg-[#FBF9EE] px-4 py-3">
                <Ionicons name="archive-outline" size={18} color={colors.text} />
                <Text className="flex-1 text-[13px] leading-5 text-text">
                  Proyecto archivado: las tareas son de solo lectura.
                </Text>
              </View>
            ) : null}

            {/* Progreso (RF-11, calculado por el backend) */}
            <View className="rounded-2xl border border-secondary bg-white px-5 py-5">
              <View className="flex-row items-end justify-between">
                <View>
                  <Text className="text-[11px] font-semibold text-text opacity-60">
                    PROGRESO
                  </Text>
                  <Text
                    style={{ fontFamily: 'Georgia' }}
                    className="mt-1 text-[44px] leading-[46px] text-primary"
                  >
                    {progreso ? `${progreso.progreso.toFixed(progreso.progreso % 1 === 0 ? 0 : 1)}` : '—'}
                    <Text className="text-[22px]">%</Text>
                  </Text>
                </View>
                {progreso ? (
                  <View className="items-end">
                    <Text className="text-[13px] text-text opacity-75">
                      {progreso.hechas} de {progreso.total} hechas
                    </Text>
                    {progreso.vencidas > 0 ? (
                      <Text className="mt-1 text-[13px] font-semibold text-[#B3261E]">
                        {progreso.vencidas} {progreso.vencidas === 1 ? 'vencida' : 'vencidas'}
                      </Text>
                    ) : (
                      <Text className="mt-1 text-[13px] text-text opacity-60">Sin vencidas</Text>
                    )}
                  </View>
                ) : null}
              </View>
              <View className="mt-4">
                <ProgresoBar progreso={progreso?.progreso ?? 0} />
              </View>
              {progreso ? (
                <View className="mt-4 flex-row border-t border-secondary pt-4">
                  <Dato etiqueta="Pendientes" valor={String(progreso.pendientes)} />
                  <Separador />
                  <Dato etiqueta="En curso" valor={String(progreso.enCurso)} />
                  <Separador />
                  <Dato etiqueta="Hechas" valor={String(progreso.hechas)} />
                </View>
              ) : progresoQuery.isLoading ? (
                <ActivityIndicator className="mt-4" color={colors.primary} />
              ) : (
                <Text className="mt-4 text-[13px] text-[#B3261E]">
                  {mensajeDeError(progresoQuery.error, 'No pudimos cargar el progreso.')}
                </Text>
              )}
            </View>

            {/* Encabezado de la lista */}
            <View className="mb-2 mt-6 flex-row items-center justify-between">
              <Text className="text-[13px] font-semibold text-text opacity-70">
                Tareas y subtareas{tareasQuery.data ? ` · ${tareasQuery.data.meta.total} registros` : ''}
              </Text>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Ver todas las tareas con filtros"
                onPress={() => navigation.navigate('Tareas', { proyectoId })}
                className="flex-row items-center gap-1 rounded-full px-2 py-1 active:bg-secondary"
                hitSlop={6}
              >
                <Text className="text-[13px] font-semibold text-primary">Ver todas</Text>
                <Ionicons name="chevron-forward" size={15} color={colors.primary} />
              </Pressable>
            </View>
            {tareasQuery.data && tareasQuery.data.meta.totalPaginas > 1 ? (
              <Text className="mb-3 text-[12px] leading-4 text-text">
                Vista parcial: primera página. Usa «Ver todas» y «Cargar más» para consultar otros resultados.
              </Text>
            ) : null}
            <SubtareasSinPadre
              tareas={jerarquia.sinPadreVisible}
              soloLectura={archivado || cambiarEstado.isPending}
              onAbrir={(tareaId) => navigation.navigate('TareaDetalle', { tareaId })}
              onCambiarEstado={(tarea, estado) => cambiarEstado.mutate({ id: tarea.id, estado })}
            />
          </>
        }
        ListEmptyComponent={
          tareasQuery.isLoading ? (
            <View className="items-center py-10">
              <ActivityIndicator color={colors.primary} />
            </View>
          ) : tareasQuery.isError ? (
            <View className="rounded-2xl border border-[#E5B8B3] bg-[#FAE8E6] px-5 py-5">
              <Text className="text-[14px] leading-5 text-[#8C2F28]">
                No pudimos cargar las tareas. {mensajeDeError(tareasQuery.error)}
              </Text>
            </View>
          ) : tareas.length > 0 ? undefined : (
            <View className="rounded-2xl border border-secondary bg-white">
              <EmptyState
                icono="checkbox-outline"
                titulo="Aún no hay tareas en este proyecto"
                detalle="Crea la primera tarea y aparecerá aquí, en el Kanban y en el calendario si tiene fecha límite."
                accion={
                  puedeCrear ? (
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel="Nueva tarea"
                      testID="tareas-vacio-crear"
                      onPress={irANuevaTarea}
                      className="min-h-[48px] flex-row items-center justify-center gap-2 rounded-xl border border-primary px-5 py-3 active:bg-secondary"
                    >
                      <Ionicons name="add" size={18} color={colors.primary} />
                      <Text className="text-[15px] font-semibold text-primary">Nueva tarea</Text>
                    </Pressable>
                  ) : undefined
                }
              />
            </View>
          )
        }
        renderItem={({ item }) => (
          <TareaGrupo
            key={`${proyectoId}:${item.padre.id}`}
            grupo={item}
            soloLectura={archivado || cambiarEstado.isPending}
            onCambiarEstado={(tarea, siguiente) =>
              cambiarEstado.mutate({ id: tarea.id, estado: siguiente })
            }
            onAbrir={(tareaId) => navigation.navigate('TareaDetalle', { tareaId })}
          />
        )}
        ListFooterComponent={
          puedeEliminar ? (
            <View className="mt-10 border-t border-secondary pt-5">
              <Text className="mb-2 text-[12px] leading-4 text-text opacity-60">
                Eliminar el proyecto borra también sus tareas, subtareas, comentarios y adjuntos.
              </Text>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Eliminar proyecto"
                accessibilityState={{ disabled: eliminar.isPending, busy: eliminar.isPending }}
                testID="proyecto-eliminar"
                disabled={eliminar.isPending}
                onPress={confirmarEliminar}
                className="min-h-[48px] flex-row items-center justify-center gap-2 rounded-xl border border-[#E5B8B3] px-5 py-3 active:bg-[#FAE8E6]"
              >
                {eliminar.isPending ? (
                  <>
                    <ActivityIndicator size="small" color="#8C2F28" />
                    <Text className="text-[15px] font-semibold text-[#8C2F28]">Eliminando…</Text>
                  </>
                ) : (
                  <Text className="text-[15px] font-semibold text-[#8C2F28]">Eliminar proyecto</Text>
                )}
              </Pressable>
            </View>
          ) : undefined
        }
      />

      {errorBorrado ? (
        <View className="absolute bottom-24 left-4 right-4 rounded-xl border border-[#E5B8B3] bg-[#FAE8E6] px-4 py-3">
          <Text accessibilityLiveRegion="polite" className="text-[13px] leading-5 text-[#8C2F28]">{errorBorrado}</Text>
        </View>
      ) : null}

      {cambiarEstado.isError ? (
        <View className="absolute bottom-24 left-4 right-4 rounded-xl border border-[#E5B8B3] bg-[#FAE8E6] px-4 py-3">
          <Text className="text-[13px] leading-5 text-[#8C2F28]">
            {mensajeDeError(cambiarEstado.error)}
          </Text>
        </View>
      ) : null}
    </View>
  );
}

function Dato({ etiqueta, valor }: { etiqueta: string; valor: string }) {
  return (
    <View className="flex-1 items-center">
      <Text style={{ fontFamily: 'Georgia' }} className="text-[19px] text-text">
        {valor}
      </Text>
      <Text className="mt-0.5 text-[11px] text-text opacity-60">{etiqueta}</Text>
    </View>
  );
}

function Separador() {
  return <View className="w-px bg-secondary" />;
}
