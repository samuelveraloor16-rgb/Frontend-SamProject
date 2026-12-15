import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { ActivityIndicator, AppState, Pressable, ScrollView, Text, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { BottomTabScreenProps } from '@react-navigation/bottom-tabs';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useQueryClient } from '@tanstack/react-query';
import { useAuth } from '../auth/AuthContext';
import { MiDiaController } from '../lib/MiDiaController';
import { fechaMiDia, gruposMiDia, prioridadesMiDia, resolverZonaMiDia } from '../lib/miDia';
import type { GrupoMiDia } from '../api/miDia';
import type { Proyecto } from '../api/types';
import type { PrincipalTabParamList, RootStackParamList } from '../navigation/types';
import { colors } from '../theme/colors';

export function MiDiaScreen({ navigation }: BottomTabScreenProps<PrincipalTabParamList, 'MiDia'>) {
  const auth = useAuth();
  const queryClient = useQueryClient();
  const sello = auth.capturarSesion();
  if (!sello) return null;
  return <MiDiaZona key={`${sello.usuarioId}:${sello.generation}:${sello.tokenVersion}`}
    vigente={() => auth.esSesionActual(sello)} abrir={(id, proyecto) => {
      if (!auth.esSesionActual(sello)) return;
      queryClient.removeQueries({ queryKey: ['tarea', id], exact: true });
      queryClient.setQueryData(['proyecto', proyecto.id], proyecto);
      navigation.getParent<NativeStackNavigationProp<RootStackParamList>>()?.navigate('TareaDetalle', { tareaId: id });
    }}
    preguntar={() => { if (auth.esSesionActual(sello)) navigation.getParent<NativeStackNavigationProp<RootStackParamList>>()?.navigate('Chat', { vista: { tipo: 'MI_DIA' } }); }}
    crearCaptura={() => {
      if (!auth.esSesionActual(sello)) return;
      navigation.getParent<NativeStackNavigationProp<RootStackParamList>>()?.navigate('CapturaRapida');
    }} />;
}

/** Cada activación captura de nuevo la zona. Nunca se recicla un controller de otra zona. */
function MiDiaZona({ vigente, abrir, crearCaptura, preguntar }: {
  vigente: () => boolean; abrir: (id: string, proyecto: Proyecto) => void; crearCaptura: () => void; preguntar: () => void;
}) {
  const [contexto, setContexto] = useState<{ zona: string | null; epoch: number } | null>(null);
  const epoch = useRef(0);
  const controller = useRef<MiDiaController | null>(null);
  const current = useRef(vigente);
  useEffect(() => { current.current = vigente; }, [vigente]);
  const activar = useCallback(() => {
    controller.current?.limpiar(); controller.current = null;
    if (current.current()) setContexto({ zona: resolverZonaMiDia(), epoch: ++epoch.current });
  }, []);
  useFocusEffect(useCallback(() => {
    let anterior = AppState.currentState;
    activar();
    const sub = AppState.addEventListener('change', estado => {
      if (estado !== 'active') { controller.current?.limpiar(); setContexto(null); }
      else if (anterior !== 'active') activar();
      anterior = estado;
    });
    return () => { sub.remove(); controller.current?.limpiar(); controller.current = null; setContexto(null); };
  }, [activar]));
  return <SafeAreaView style={{ flex: 1, backgroundColor: colors.background }}>
    <Accion titulo="Preguntar al asistente" ejecutar={preguntar} />
    {!contexto ? <ActivityIndicator color={colors.primary} /> : !contexto.zona
      ? <View style={{ padding: 20 }}><Texto>Zona horaria no disponible. Revisa la zona del dispositivo y vuelve a intentarlo.</Texto><Accion titulo="Comprobar zona" ejecutar={activar} /></View>
      : <MiDiaContenido key={`${contexto.zona}:${contexto.epoch}`} zona={contexto.zona} vigente={vigente} abrir={abrir} crearCaptura={crearCaptura} registrar={c => { controller.current = c; }} />}
  </SafeAreaView>;
}

function MiDiaContenido({ zona, vigente, abrir, crearCaptura, registrar }: { zona: string; vigente: () => boolean;
  abrir: (id: string, proyecto: Proyecto) => void; crearCaptura: () => void; registrar: (c: MiDiaController) => void }) {
  const [controller] = useState(() => new MiDiaController(zona, vigente));
  const state = useSyncExternalStore(controller.subscribe, controller.getSnapshot, controller.getSnapshot);
  const [register] = useState(() => registrar);
  useEffect(() => { register(controller); void controller.cargar(); return controller.limpiar; }, [controller, register]);
  const datos = state.datos;
  const bloqueado = state.cargando || !!state.abriendo;
  return <ScrollView contentContainerStyle={{ padding: 20, paddingBottom: 48 }}>
    <Text accessibilityRole="header" style={{ fontSize: 24, fontWeight: '600', color: colors.primary, marginVertical: 16 }}>Mi día</Text>
    <Texto>Experimental · Tus tareas asignadas en espacios con acceso vigente.</Texto>
    <Texto>Zona: {zona}</Texto>
    <Accion titulo="Captura rápida de tarea" ejecutar={crearCaptura} />
    <View accessibilityLabel="Grupos de Mi día" style={{ flexDirection: 'row', flexWrap: 'wrap', marginVertical: 12 }}>
      {(Object.keys(gruposMiDia) as GrupoMiDia[]).map(grupo => <Accion key={grupo} titulo={gruposMiDia[grupo]}
        seleccionado={state.grupo === grupo} ejecutar={() => void controller.seleccionar(grupo)} />)}
    </View>
    {state.grupo === 'PROXIMAS' ? <Texto>Futuras. Incluye sin fecha.</Texto> : null}
    {state.cargando ? <View accessibilityLiveRegion="polite"><ActivityIndicator color={colors.primary} /><Texto>Cargando Mi día…</Texto></View> : null}
    {state.error ? <View accessibilityLiveRegion="polite"><Texto>{state.error}</Texto><Accion titulo={state.noDisponible ? 'Comprobar disponibilidad' : 'Reintentar'} ejecutar={() => void controller.cargar()} /></View> : null}
    {!state.error ? <Accion titulo="Actualizar Mi día" bloqueado={bloqueado} ejecutar={() => void controller.cargar()} /> : null}
    {datos ? <>
      <Texto>{gruposMiDia[state.grupo]}: {datos.meta.total}</Texto>
      <Texto>Consulta: {fechaMiDia(datos.corte, datos.zona)}. No es una vista en tiempo real.</Texto>
      {!datos.items.length ? <Texto>{datos.meta.total === 0 ? 'No tienes tareas en este grupo.' : 'Esta página ya no tiene tareas. Actualiza el grupo.'}</Texto> : null}
      {datos.items.map(tarea => <View key={tarea.id} style={{ borderBottomWidth: 1, borderBottomColor: colors.secondary, paddingVertical: 16 }}>
        <Text style={{ color: colors.text, fontSize: 16, lineHeight: 24, fontWeight: '600' }}>{tarea.titulo}</Text>
        <Texto>Prioridad: {prioridadesMiDia[tarea.prioridad]} · {tarea.estado === 'EN_CURSO' ? 'En curso' : 'Pendiente'}</Texto>
        <Texto>{fechaMiDia(tarea.fechaLimite, datos.zona)}{tarea.vencida ? ' · Vencida' : ''}</Texto>
        <Texto>Proyecto: {tarea.proyecto.nombre}</Texto><Texto>Espacio: {tarea.espacio.nombre}</Texto>
        {tarea.tareaPadreId ? <Texto>Subtarea</Texto> : null}
        <Accion titulo={state.abriendo === tarea.id ? 'Verificando acceso…' : 'Abrir tarea'} etiqueta={`Abrir tarea: ${tarea.titulo}`}
          bloqueado={bloqueado} ejecutar={() => void controller.abrir(tarea.id, abrir)} />
      </View>)}
      {datos.meta.totalPaginas > 0 ? <Texto>Página {datos.meta.page} de {datos.meta.totalPaginas}</Texto> : null}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
        {datos.meta.page > 1 ? <Accion titulo="Página anterior" bloqueado={bloqueado} ejecutar={() => void controller.paginar(-1)} /> : null}
        {datos.meta.page < datos.meta.totalPaginas ? <Accion titulo="Página siguiente" bloqueado={bloqueado} ejecutar={() => void controller.paginar(1)} /> : null}
      </View>
    </> : null}
  </ScrollView>;
}
function Texto({ children }: { children: React.ReactNode }) {
  return <Text style={{ fontSize: 14, lineHeight: 22, color: colors.text, marginTop: 4 }}>{children}</Text>;
}
function Accion({ titulo, etiqueta, ejecutar, seleccionado, bloqueado = false }: { titulo: string; etiqueta?: string;
  ejecutar: () => void; seleccionado?: boolean; bloqueado?: boolean }) {
  return <Pressable accessibilityRole="button" accessibilityLabel={etiqueta ?? titulo}
    accessibilityState={{ disabled: bloqueado, selected: seleccionado }} disabled={bloqueado} onPress={ejecutar}
    style={{ minHeight: 44, minWidth: 44, justifyContent: 'center', alignSelf: 'flex-start', paddingHorizontal: 8,
      backgroundColor: seleccionado ? colors.secondary : undefined, borderRadius: 8 }}>
    <Text style={{ fontSize: 14, color: colors.primary, fontWeight: '600', textDecorationLine: seleccionado ? 'underline' : 'none' }}>{titulo}</Text>
  </Pressable>;
}
