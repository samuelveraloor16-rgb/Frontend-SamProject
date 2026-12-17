import { useCallback, useState, useSyncExternalStore } from 'react';
import { ActivityIndicator, AppState, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useFocusEffect, useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useAuth } from '../auth/AuthContext';
import type { SelloSesion } from '../auth/SessionController';
import { getToken } from '../api/tokenStorage';
import { obtenerMetricasProyecto, obtenerProyectoParaPanel, type MetricasProyecto } from '../api/metricas';
import { PanelProyectoController } from '../lib/PanelProyectoController';
import type { RootStackParamList } from '../navigation/types';
import { ScreenHeader } from '../components/ScreenHeader';
import { PrimaryButton } from '../components/PrimaryButton';
import { colors } from '../theme/colors';
import { ReportesProyecto } from '../components/ReportesProyecto';

export function PanelProyectoScreen() {
  const { params: { proyectoId } } = useRoute<RouteProp<RootStackParamList, 'PanelProyecto'>>();
  const { capturarSesion } = useAuth();
  const sello = capturarSesion(), jwt = getToken();
  return sello && jwt ? <PanelSesion key={`${proyectoId}:${sello.usuarioId}:${sello.generation}:${sello.tokenVersion}`} proyectoId={proyectoId} sello={sello} jwt={jwt} /> : null;
}
function PanelSesion({ proyectoId, sello, jwt }: { proyectoId: string; sello: SelloSesion; jwt: string }) {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { esSesionActual, salirLocalSiSesionActual } = useAuth();
  const [controller] = useState(() => new PanelProyectoController({
    proyectoId, sello, jwt, vigente: esSesionActual, metricas: obtenerMetricasProyecto, proyecto: obtenerProyectoParaPanel,
    unauthorized: capturado => { if (esSesionActual(capturado)) void salirLocalSiSesionActual(capturado, 'Tu sesión expiró. Inicia sesión nuevamente.'); },
  }));
  const datos = useSyncExternalStore(controller.subscribe, controller.getSnapshot, controller.getSnapshot);
  useFocusEffect(useCallback(() => {
    const cargar = () => { controller.activar(); void controller.cargar(); };
    if (AppState.currentState === 'active') cargar();
    const sub = AppState.addEventListener('change', state => { if (state === 'active') cargar(); else controller.suspender(); });
    return () => { sub.remove(); controller.suspender(); };
  }, [controller]));
  const ocupado = datos.fase === 'cargando';
  return <View style={styles.screen}>
    <ScreenHeader titulo="Panel del proyecto" />
    <ScrollView contentContainerStyle={styles.content}>
      {datos.proyecto && <><Text accessibilityRole="header" style={styles.heading}>{datos.proyecto.nombre}</Text>
        {datos.proyecto.archivado && <Text style={styles.archive}>Proyecto archivado · solo lectura</Text>}</>}
      {(ocupado || datos.fase === 'inicial') && <View accessibilityLiveRegion="polite" style={styles.section}><ActivityIndicator color={colors.primary} /><Text style={styles.body}>Actualizando el panel…</Text></View>}
      {datos.error && <View accessibilityLiveRegion="polite" style={styles.warning}><Text style={styles.body}>{datos.error}</Text><Text style={styles.body}>Conéctate y reintenta para ver información actualizada.</Text></View>}
      {datos.metricas && <MetricasPanel metricas={datos.metricas} />}
      {datos.metricas && <ReportesProyecto id={proyectoId} sello={sello} jwt={jwt} sinAcceso={controller.denegarAcceso} />}
      <PrimaryButton titulo={datos.error ? 'Reintentar panel' : 'Actualizar panel'} cargando={ocupado} onPress={() => void controller.cargar()} />
      {datos.fase === 'sin-acceso' && <View style={styles.section}><PrimaryButton titulo="Volver al inicio" onPress={() => navigation.navigate('Principal')} /></View>}
      <Text style={styles.note}>El panel no es en tiempo real. Se consulta al volver a esta pantalla o al actualizar. Sin conexión no se puede comprobar si el acceso sigue vigente.</Text>
    </ScrollView>
  </View>;
}

/** Solo geometría: las etiquetas siempre presentan los valores crudos del backend. */
export function MetricasPanel({ metricas: m }: { metricas: MetricasProyecto }) {
  return <>
    <View style={styles.progress}>
      <Text style={styles.body}>Avance del proyecto</Text>
      <Text style={styles.number}>{m.progreso}%</Text>
      <View accessibilityRole="progressbar" accessibilityLabel="Avance del proyecto" accessibilityValue={{ min: 0, max: 100, now: m.progreso, text: `${m.progreso}%` }} style={styles.track}>
        <View style={[styles.fill, { width: `${m.progreso}%`, backgroundColor: colors.primary }]} />
      </View>
      <Text style={styles.body}>{m.hechas} completadas · Total: {m.total}</Text>
      <Text style={styles.note}>El total cuenta tareas sin subtareas y cada subtarea.</Text>
    </View>
    <Text style={styles.note}>Actualizado: {new Date(m.calculadoEn).toLocaleString('es')}</Text>
    <View style={styles.section}>
      <Text accessibilityRole="header" style={styles.heading}>Tareas y subtareas</Text>
      {m.tareasPrincipales !== undefined && m.subtareas !== undefined ? <>
        <Text style={styles.body}>Tareas principales: {m.tareasPrincipales}</Text>
        <Text style={styles.body}>Subtareas: {m.subtareas}</Text>
        <Text style={styles.note}>Las tareas principales incluyen las que tienen subtareas. El total de avance no cuenta esos padres aparte, por lo que no es la suma de estas cifras.</Text>
      </> : <Text style={styles.body}>Desglose de tareas y subtareas no disponible.</Text>}
    </View>
    {m.total === 0 && <Text accessibilityLiveRegion="polite" style={styles.archive}>Este proyecto aún no tiene tareas contables: el servidor confirma total 0, sin pendientes, en curso ni vencidas.</Text>}
    <View style={styles.section}>
      <Text accessibilityRole="header" style={styles.heading}>Tareas por estado</Text>
      <Barra etiqueta="Pendientes (sin iniciar)" valor={m.pendientes} total={m.total} color={colors.text} />
      <Barra etiqueta="En curso" valor={m.enCurso} total={m.total} color={colors.tertiary} />
      <Barra etiqueta="Completadas" valor={m.hechas} total={m.total} color={colors.primary} />
      <Text style={styles.body}>Trabajo pendiente: {m.trabajoPendiente}</Text>
      <Text style={styles.note}>Incluye pendientes y en curso. Composición del total: tareas sin subtareas y cada subtarea; una tarea con subtareas no se cuenta aparte, solo sus subtareas.</Text>
    </View>
    <View style={styles.warning}>
      <Text accessibilityRole="header" style={styles.heading}>Trabajo pendiente y vencidas</Text>
      <View
        accessible
        accessibilityLabel={`Trabajo pendiente: ${m.trabajoPendiente} de ${m.total}. Vencidas: ${m.vencidas}, incluidas en el trabajo pendiente; no se suman.`}
      >
        <View importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
          <View style={styles.trackLarge}>
            <View style={[styles.fillPendiente, { width: `${ancho(m.trabajoPendiente, m.total)}%` }]}>
              {m.trabajoPendiente > 0 && m.vencidas > 0 && (
                <View style={[styles.vencidaBand, { width: `${ancho(m.vencidas, m.trabajoPendiente)}%` }]} />
              )}
            </View>
          </View>
          <View style={styles.legend}>
            <View style={[styles.swatch, styles.swatchPendiente]} />
            <Text style={styles.legendText}>Trabajo pendiente: {m.trabajoPendiente} de {m.total}</Text>
          </View>
          <View style={styles.legend}>
            <View style={[styles.swatch, styles.swatchVencida]} />
            <Text style={styles.legendText}>Vencidas: {m.vencidas} · subconjunto ya incluido, no se suma</Text>
          </View>
        </View>
      </View>
      <Text style={styles.body}>Las vencidas son parte del trabajo pendiente, no un estado adicional: su banda se dibuja dentro del tramo pendiente y no se añade al total.</Text>
      <Text style={styles.note}>Las barras solo comparan cada cifra con el total del servidor; no se recalculan porcentajes ni métricas de negocio.</Text>
    </View>
    <Text style={styles.note}>Ritmo semanal: {m.ritmo.disponible ? 'disponible' : `no disponible (${m.ritmo.motivo})`}. Este panel no calcula ni estima fechas.</Text>
  </>;
}
/** Geometría de presentación: compara una cifra cruda con una base del backend; no crea métricas. */
function ancho(valor: number, base: number) {
  if (!(base > 0)) return 0;
  return Math.max(0, Math.min(100, valor / base * 100));
}
function Barra({ etiqueta, valor, total, color }: { etiqueta: string; valor: number; total: number; color: string }) {
  return <View accessible accessibilityLabel={`${etiqueta}: ${valor}`} style={styles.bar}>
    <Text style={styles.body}>{etiqueta}: {valor}</Text>
    <View importantForAccessibility="no-hide-descendants" accessibilityElementsHidden style={styles.track}>
      <View style={[styles.fill, { width: `${ancho(valor, total)}%`, backgroundColor: color }]} />
    </View>
  </View>;
}
const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  content: { padding: 20, paddingBottom: 48, gap: 16 },
  heading: { fontFamily: 'Georgia', fontSize: 24, color: colors.primary, marginBottom: 8 },
  body: { fontSize: 16, lineHeight: 24, color: colors.text },
  note: { fontSize: 14, lineHeight: 21, color: colors.text },
  number: { fontFamily: 'Georgia', fontSize: 48, color: colors.primary, marginVertical: 8 },
  progress: { borderLeftWidth: 4, borderColor: colors.primary, backgroundColor: colors.secondary, padding: 20, gap: 12 },
  section: { paddingVertical: 12, gap: 12 },
  archive: { backgroundColor: colors.secondary, color: colors.text, padding: 16, fontSize: 16, lineHeight: 24 },
  warning: { borderLeftWidth: 4, borderColor: colors.tertiary, padding: 16, backgroundColor: '#FFFFFF', gap: 8 },
  bar: { gap: 8, paddingVertical: 6 },
  track: { height: 12, borderRadius: 6, overflow: 'hidden', backgroundColor: '#E5EAE5' },
  fill: { height: '100%', borderRadius: 6, overflow: 'hidden' },
  trackLarge: { height: 18, borderRadius: 9, overflow: 'hidden', backgroundColor: '#E5EAE5', marginBottom: 10 },
  fillPendiente: { height: '100%', borderRadius: 9, overflow: 'hidden', backgroundColor: colors.text },
  vencidaBand: { position: 'absolute', left: 0, top: 3, bottom: 3, borderRadius: 6, borderWidth: 1, borderColor: colors.primary, backgroundColor: colors.tertiary },
  legend: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 3 },
  legendText: { flexShrink: 1, fontSize: 15, lineHeight: 22, color: colors.text },
  swatch: { width: 14, height: 14, borderRadius: 3 },
  swatchPendiente: { backgroundColor: colors.text },
  swatchVencida: { borderWidth: 1, borderColor: colors.primary, backgroundColor: colors.tertiary },
});
