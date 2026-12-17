import { useCallback, useEffect, useRef, useState } from 'react';
import { Image, View, ActivityIndicator, Text, Linking } from 'react-native';
import { NavigationContainer, createNavigationContainerRef, type LinkingOptions } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { Ionicons } from '@expo/vector-icons';
import Constants from 'expo-constants';
import { LoginScreen } from '../screens/LoginScreen';
import { RegistroScreen } from '../screens/RegistroScreen';
import { HomeScreen } from '../screens/HomeScreen';
import { NotificacionesScreen } from '../screens/NotificacionesScreen';
import { BandejaTabScreen } from '../screens/BandejaTabScreen';
import { MiDiaScreen } from '../screens/MiDiaScreen';
import { EspacioScreen } from '../screens/EspacioScreen';
import { MiembrosEspacioScreen } from '../screens/MiembrosEspacioScreen';
import { ProyectoScreen } from '../screens/ProyectoScreen';
import { HistorialScreen } from '../screens/HistorialScreen';
import { ChatScreen } from '../screens/ChatScreen';
import { PanelProyectoScreen } from '../screens/PanelProyectoScreen';
import { TareasScreen } from '../screens/TareasScreen';
import { TareaDetalleScreen } from '../screens/TareaDetalleScreen';
import { CrearTareaScreen } from '../screens/CrearTareaScreen';
import { KanbanScreen } from '../screens/KanbanScreen';
import { CalendarioScreen } from '../screens/CalendarioScreen';
import { TareaRapidaScreen } from '../screens/TareaRapidaScreen';
import { CapturaRapidaScreen } from '../screens/CapturaRapidaScreen';
import { AceptarInvitacionScreen } from '../screens/AceptarInvitacionScreen';
import { InvitacionesScreen } from '../screens/InvitacionesScreen';
import { RecuperarScreen, ResetScreen } from '../screens/RecuperacionScreen';
import { PerfilScreen, CambiarContrasenaScreen } from '../screens/PerfilScreen';
import { VerificarCorreoScreen } from '../screens/VerificarCorreoScreen';
import { PrimaryButton } from '../components/PrimaryButton';
import { parseResetLink, resolveExpoGoResetBase, ResetLinkCoordinator, type ResetLinkState } from '../lib/resetLink';
import { parseVerifyEmailLink, VerifyEmailLinkCoordinator, type VerifyEmailLinkState } from '../lib/verifyEmailLink';
import { useAuth } from '../auth/AuthContext';
import { colors } from '../theme/colors';
import type { PrincipalTabParamList, RootStackParamList } from './types';

const Stack = createNativeStackNavigator<RootStackParamList>();
const Tabs = createBottomTabNavigator<PrincipalTabParamList>();

/** Inicio, Bandeja y experimento Mi día; tarea rápida conserva su acceso. */
function PrincipalTabs() {
  return (
    <Tabs.Navigator
      screenOptions={({ route }) => ({
        headerShown: false,
        tabBarActiveTintColor: colors.primary,
        tabBarInactiveTintColor: '#8A968E',
        tabBarStyle: { backgroundColor: '#FFFFFF', borderTopColor: colors.secondary },
        tabBarLabelStyle: { fontSize: 12, fontWeight: '600' },
        tabBarIcon: ({ color, size }) => (
          <Ionicons
            name={route.name === 'Inicio' ? 'home-outline' : route.name === 'MiDia' ? 'sunny-outline' : 'file-tray-outline'}
            size={size}
            color={color}
          />
        ),
      })}
    >
      <Tabs.Screen name="Inicio" component={HomeScreen} />
      <Tabs.Screen name="Bandeja" component={BandejaTabScreen} options={{ title: 'Bandeja' }} />
      <Tabs.Screen name="MiDia" component={MiDiaScreen} options={{ title: 'Mi día' }} />
    </Tabs.Navigator>
  );
}

const expoGoResetBase = resolveExpoGoResetBase({
  development: __DEV__, executionEnvironment: Constants.executionEnvironment,
  expoVersion: Constants.expoVersion, hostUri: Constants.expoConfig?.hostUri,
});

/** Reset se consume fuera del estado de navegación, incluido Expo Go actual. */
const linking: LinkingOptions<RootStackParamList> = {
  prefixes: ['samproject://'],
  async getInitialURL() { const url = await Linking.getInitialURL(); return url && !parseResetLink(url, expoGoResetBase) && !parseVerifyEmailLink(url) ? url : null; },
  subscribe(listener) { const sub = Linking.addEventListener('url', ({ url }) => { if (!parseResetLink(url, expoGoResetBase) && !parseVerifyEmailLink(url)) listener(url); }); return () => sub.remove(); },
  config: {
    screens: {
      Principal: {
        screens: {
          Inicio: 'inicio',
          Bandeja: 'bandeja',
        },
      },
      Espacio: 'espacios/:espacioId',
      Proyecto: 'proyectos/:proyectoId',
      Calendario: 'espacios/:espacioId/calendario',
      AceptarInvitacion: 'invitar',
    },
  },
};

/** Pantalla de arranque mientras se hidrata el token desde SecureStore. */
function PantallaDeCarga() {
  return (
    <View className="flex-1 items-center justify-center bg-background">
      <Image
        source={require('../../assets/Logo.png')}
        accessibilityLabel="Logotipo de SamProject"
        resizeMode="contain"
        style={{ width: 200, height: 112 }}
      />
      <ActivityIndicator className="mt-6" color={colors.primary} />
    </View>
  );
}

export function AppNavigator() {
  const { estado, usuario, aviso, errorValidacion, revalidar, salirLocal, reintentarBorrado, push, capturarSesion, esSesionActual } = useAuth();
  const salidaLocalEnCurso = useRef(false);
  const abandonarSesionLocal = async () => {
    if (salidaLocalEnCurso.current || estado !== 'error-validacion') return;
    salidaLocalEnCurso.current = true;
    try { await salirLocal('Abandonaste la sesión local. Inicia sesión para volver a usar tu cuenta. No se invalidaron sesiones en el servidor.'); }
    finally { salidaLocalEnCurso.current = false; }
  };
  const [navigationRef] = useState(() => createNavigationContainerRef<RootStackParamList>());
  useEffect(() => () => push.setNavigator(null), [push]);
  const coordinator = useRef(new ResetLinkCoordinator(expoGoResetBase));
  const verifyCoordinator = useRef(new VerifyEmailLinkCoordinator());
  const [reset, setReset] = useState<ResetLinkState | null>(null);
  const [verifyEmail, setVerifyEmail] = useState<VerifyEmailLinkState | null>(null);
  const consumirVerificacion = useCallback((id: number) => {
    const token = verifyCoordinator.current.consume(id);
    setVerifyEmail(current => current?.id === id ? { ...current, token: null } : current);
    return token;
  }, []);
  const cerrarVerificacion = useCallback((id: number) => {
    setVerifyEmail(verifyCoordinator.current.close(id));
  }, []);
  const [recuperar, setRecuperar] = useState(false);
  useEffect(() => {
    let activo = true;
    const handle = (url: string, initial = false) => {
      const parsed = parseResetLink(url, expoGoResetBase);
      if (parsed) {
        setVerifyEmail(null); setRecuperar(false); setReset(coordinator.current.receive(url, initial)); return;
      }
      if (parseVerifyEmailLink(url)) {
        setReset(null); setRecuperar(false); setVerifyEmail(verifyCoordinator.current.receive(url));
      }
    };
    const sub = Linking.addEventListener('url', ({ url }) => handle(url));
    void Linking.getInitialURL().then(url => { if (activo && url) handle(url, true); }).catch(() => {});
    return () => { activo = false; sub.remove(); };
  }, []);

  const errorBorrado = <View className="flex-1 justify-center bg-background px-6"><Text accessibilityRole="header" className="text-primary text-[24px] mb-4">No se pudo proteger la sesión</Text>{aviso ? <Text accessibilityLiveRegion="polite" className="text-text mb-3">{aviso}</Text> : null}<Text accessibilityLiveRegion="polite" className="text-text mb-5">{errorValidacion}</Text><PrimaryButton titulo="Reintentar" onPress={() => void reintentarBorrado()} /></View>;
  if (verifyEmail) return <VerificarCorreoScreen key={verifyEmail.id} enlace={verifyEmail} consumir={consumirVerificacion} cerrar={cerrarVerificacion} />;
  if (reset) {
    const bloqueado = estado === 'borrando' || estado === 'error-borrado';
    return <View style={{ flex: 1 }}>
      <View style={{ flex: 1, display: bloqueado ? 'none' : 'flex' }} accessibilityElementsHidden={bloqueado} importantForAccessibility={bloqueado ? 'no-hide-descendants' : 'auto'}>
        <ResetScreen key={reset.id} token={reset.token} esActual={() => coordinator.current.isCurrent(reset.id)} descartar={() => setReset(coordinator.current.discard(reset.id))} cerrar={() => setReset(coordinator.current.close(reset.id))} solicitar={() => { const siguiente = coordinator.current.close(reset.id); setReset(siguiente); if (!siguiente) setRecuperar(true); }} />
      </View>
      {estado === 'borrando' ? <PantallaDeCarga /> : estado === 'error-borrado' ? errorBorrado : null}
    </View>;
  }
  if (estado === 'error-borrado') return errorBorrado;
  if (estado === 'borrando') return <PantallaDeCarga />;
  if (recuperar) return <RecuperarScreen navigation={{ goBack: () => setRecuperar(false) }} />;

  if (estado === 'cargando') {
    return <PantallaDeCarga />;
  }
  if (estado === 'error-validacion') return <View className="flex-1 justify-center bg-background px-6">
    <Text accessibilityRole="header" className="text-primary text-[24px] mb-4">Comprobar sesión</Text>
    {aviso ? <Text accessibilityLiveRegion="polite" className="text-text mb-3">{aviso}</Text> : null}
    <Text accessibilityLiveRegion="polite" className="text-text mb-5">{errorValidacion}</Text>
    <PrimaryButton titulo="Reintentar" onPress={() => void revalidar()} />
    <Text className="text-text mt-6 mb-3">También puedes abandonar la sesión en este dispositivo y volver al acceso. Esto no invalida sesiones en el servidor. Para usar tu cuenta después, tendrás que iniciar sesión de nuevo.</Text>
    <PrimaryButton titulo="Abandonar sesión local y volver al acceso" onPress={() => void abandonarSesionLocal()} />
  </View>;

  const autenticado = estado === 'autenticado' && usuario != null;

  return (
    <NavigationContainer key={capturarSesion()?.generation ?? 'publico'} ref={navigationRef} linking={linking} onReady={() => {
      const sello = capturarSesion();
      push.setNavigator(id => {
        if (esSesionActual(sello) && navigationRef.isReady()) navigationRef.navigate('TareaDetalle', { tareaId: id });
      });
    }}>
      <Stack.Navigator
        screenOptions={{
          headerShown: false,
          contentStyle: { backgroundColor: colors.background },
        }}
      >
        {autenticado ? (
          <>
            <Stack.Screen name="Principal" component={PrincipalTabs} />
            <Stack.Screen name="Perfil" component={PerfilScreen} />
            <Stack.Screen name="Notificaciones" component={NotificacionesScreen} />
            <Stack.Screen name="Invitaciones" component={InvitacionesScreen} />
            <Stack.Screen name="CambiarContrasena" component={CambiarContrasenaScreen} />
            <Stack.Screen name="Espacio" component={EspacioScreen} />
            <Stack.Screen name="MiembrosEspacio" component={MiembrosEspacioScreen} />
            <Stack.Screen name="Proyecto" component={ProyectoScreen} />
            <Stack.Screen name="Historial" component={HistorialScreen} />
            <Stack.Screen name="Chat" component={ChatScreen} />
            <Stack.Screen name="PanelProyecto" component={PanelProyectoScreen} />
            <Stack.Screen name="Tareas" component={TareasScreen} />
            <Stack.Screen name="TareaDetalle" component={TareaDetalleScreen} />
            <Stack.Screen name="CrearTarea" component={CrearTareaScreen} />
            <Stack.Screen name="Kanban" component={KanbanScreen} />
            <Stack.Screen name="Calendario" component={CalendarioScreen} />
            <Stack.Screen
              name="TareaRapida"
              component={TareaRapidaScreen}
              options={{ presentation: 'modal' }}
            />
            <Stack.Screen
              name="CapturaRapida"
              component={CapturaRapidaScreen}
              options={{ presentation: 'modal' }}
            />
            <Stack.Screen name="AceptarInvitacion" component={AceptarInvitacionScreen} />
          </>
        ) : (
          <>
            <Stack.Screen name="Acceso" component={LoginScreen} />
            <Stack.Screen name="Registro" component={RegistroScreen} />
            <Stack.Screen name="Recuperar" component={RecuperarScreen} />
            <Stack.Screen name="AceptarInvitacion" component={AceptarInvitacionScreen} />
          </>
        )}
      </Stack.Navigator>
    </NavigationContainer>
  );
}
