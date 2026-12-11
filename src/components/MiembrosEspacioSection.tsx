import { useCallback, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { ActivityIndicator, Modal, Pressable, Text, View } from 'react-native';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ApiRequestError } from '../api/client';
import { cambiarRolMiembro, listarMiembrosEspacio, quitarMiembro, salirEspacio } from '../api/espacios';
import type { Espacio, MiembroEspacio, RolEspacio } from '../api/types';
import type { RootStackParamList } from '../navigation/types';
import { useSesionInvitaciones } from '../hooks/useInvitaciones';
import { avisoAdministracion, miembrosEspacioKey, mensajeMiembros, OperacionMiembro, puedeCederAdministracion, refrescarTrasMiembro } from '../lib/miembrosEspacio';
import { useGuardaContexto } from '../lib/useGuardaContexto';
import { colors } from '../theme/colors';

type Accion = { tipo: 'rol'; miembro: MiembroEspacio; rol: RolEspacio }
  | { tipo: 'quitar'; miembro: MiembroEspacio } | { tipo: 'salir' };
const roles: Record<RolEspacio, string> = { ADMINISTRADOR: 'Administrador', MIEMBRO: 'Miembro' };

/** RF07 dentro del espacio; el formulario de invitación sigue siendo el existente. */
export function MiembrosEspacioSection({ espacioId, espacio, esAdmin, onInvitar, onRevocarAdmin }: {
  espacioId: string; espacio: Espacio | null; esAdmin: boolean;
  onInvitar: () => void; onRevocarAdmin: () => void;
}) {
  const [page, setPage] = useState(1);
  const [confirmacion, setConfirmacion] = useState<Accion | null>(null);
  const { sello, vigente } = useSesionInvitaciones();
  const client = useQueryClient();
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const guarda = useGuardaContexto(`${espacioId}:${sello?.usuarioId}:${sello?.generation}:${sello?.tokenVersion}`);
  // Un cerrojo distinto por contexto y generación de autenticación.
  const operation = useMemo(() => new OperacionMiembro(), [espacioId, sello]); // eslint-disable-line react-hooks/exhaustive-deps
  const state = useSyncExternalStore(operation.subscribe, operation.getSnapshot);
  const query = useQuery({
    queryKey: [...(sello ? miembrosEspacioKey(espacioId, sello) : ['miembros-espacio', 'sin-sesion']), page],
    enabled: !!sello && vigente() && !!espacio, retry: false, gcTime: 0,
    queryFn: async ({ signal }) => {
      if (!vigente()) throw new Error('Sesión no vigente.');
      const result = await listarMiembrosEspacio(espacioId, page, signal);
      if (!vigente()) throw new Error('Sesión no vigente.');
      return result;
    },
  });
  const { refetch } = query;
  const disponible = !!espacio;
  useFocusEffect(useCallback(() => {
    if (vigente()) {
      void client.invalidateQueries({ queryKey: ['espacio', espacioId] });
      if (disponible) void refetch();
    }
    return () => setConfirmacion(null);
  }, [client, espacioId, vigente, refetch, disponible]));
  const permitido = esAdmin && !query.isError && !query.isFetching && query.isSuccess;
  // Mismo snapshot autorizado que el directorio, incluso en páginas vacías.
  // Si el dato falta o la lectura no está confirmada, la guarda falla cerrada.
  const totalAdministradores = query.isSuccess && !query.isError && !query.isFetching && vigente()
    ? query.data?.meta.totalAdministradores : undefined;
  const puedeRetirarAdmin = puedeCederAdministracion(totalAdministradores) && !query.isFetching && !query.isError;
  const actual = useRef({ permitido, personal: espacio?.esPersonal, disponible: !!espacio, puedeRetirarAdmin, miRol: espacio?.miRol });
  useLayoutEffect(() => { actual.current = { permitido, personal: espacio?.esPersonal, disponible: !!espacio, puedeRetirarAdmin, miRol: espacio?.miRol }; },
    [permitido, espacio, puedeRetirarAdmin]);
  const requiereOtroAdmin = (accion: Accion) => accion.tipo === 'salir' ? actual.current.miRol === 'ADMINISTRADOR'
    : accion.miembro.rol === 'ADMINISTRADOR' && (accion.tipo === 'quitar' || accion.rol === 'MIEMBRO');
  const abrir = (accion: Accion) => {
    if (!vigente() || !navigation.isFocused() || operation.getSnapshot().pendiente || !actual.current.disponible) return;
    if (accion.tipo !== 'salir' && !actual.current.permitido) return;
    if (accion.tipo !== 'rol' && actual.current.personal) return;
    if (accion.tipo === 'quitar' && (accion.miembro.usuarioId === sello?.usuarioId || accion.miembro.rol !== 'MIEMBRO')) return;
    if (requiereOtroAdmin(accion) && !actual.current.puedeRetirarAdmin) return;
    setConfirmacion(accion);
  };
  const confirmar = () => {
    const accion = confirmacion;
    if (!accion || !vigente() || !actual.current.disponible) return;
    if (accion.tipo !== 'salir' && !actual.current.permitido) return;
    if (accion.tipo !== 'rol' && actual.current.personal) return;
    if (accion.tipo === 'quitar' && (accion.miembro.usuarioId === sello?.usuarioId || accion.miembro.rol !== 'MIEMBRO')) return;
    if (requiereOtroAdmin(accion) && !actual.current.puedeRetirarAdmin) return;
    const vista = guarda.capturar();
    const salida = accion.tipo === 'salir' || (accion.tipo === 'quitar' && accion.miembro.usuarioId === sello?.usuarioId);
    void operation.ejecutar(
      () => accion.tipo === 'salir' ? salirEspacio(espacioId)
        : accion.tipo === 'quitar' ? quitarMiembro(espacioId, accion.miembro.usuarioId)
          : cambiarRolMiembro(espacioId, accion.miembro.usuarioId, accion.rol),
      vigente, vista,
      async () => {
        if (!vigente()) return;
        if (vista()) {
          setConfirmacion(null);
          if (accion.tipo === 'rol' && accion.miembro.usuarioId === sello?.usuarioId) onRevocarAdmin();
          // Abandonar primero el contexto revocado: no refetch de su detalle.
          if (salida) navigation.reset({ index: 0, routes: [{ name: 'Principal', params: { screen: 'Inicio' } }] });
        }
        await refrescarTrasMiembro(client, espacioId, vigente, salida);
      },
      async error => {
        if (vista()) {
          setConfirmacion(null);
          if (error instanceof ApiRequestError && error.statusCode === 403) onRevocarAdmin();
        }
        await refrescarTrasMiembro(client, espacioId, vigente);
      },
      accion.tipo === 'rol' ? 'Rol actualizado correctamente.' : salida ? 'Has salido del espacio.' : 'Miembro eliminado del espacio.',
    );
  };
  const data = !query.isError && vigente() ? query.data : undefined;
  const bloqueado = state.pendiente || query.isFetching;
  return <View className="mb-5 rounded-2xl border border-secondary bg-white px-4 py-4">
    {data && <Text className="mt-1 text-[13px] text-text">{data.meta.total} {data.meta.total === 1 ? 'miembro' : 'miembros'} en este espacio</Text>}
    {esAdmin && <Pressable accessibilityRole="button" accessibilityLabel="Invitar miembros por correo"
      disabled={!permitido || state.pendiente} onPress={() => { if (vigente() && navigation.isFocused() && actual.current.permitido && !operation.getSnapshot().pendiente) onInvitar(); }}
      className="mt-3 min-h-[48px] justify-center rounded-xl border border-tertiary bg-[#FBF9EE] px-4">
      <Text className="font-semibold text-primary">Invitar miembros</Text>
    </Pressable>}
    {query.isPending && <ActivityIndicator color={colors.primary} />}
    {query.isError && <Text accessibilityLiveRegion="polite" className="mt-3 text-[14px] text-[#8C2F28]">{mensajeMiembros(query.error)}</Text>}
    {!!espacio && <Text className="mt-3 text-[13px] leading-5 text-text">
      {espacio.esPersonal ? 'Este es tu espacio personal: en él no se eliminan miembros. Para trabajar con otras personas, usa un espacio de equipo.'
        : esAdmin ? 'Puedes eliminar a otra persona desde su ficha.' : 'Solo un administrador puede cambiar roles o eliminar miembros.'}
    </Text>}
    {data?.datos.map(miembro => <View key={miembro.usuarioId} style={{ alignSelf: 'stretch' }} className="mt-3 border-t border-secondary pt-3">
      <Text className="text-[15px] font-semibold text-text">{miembro.nombre}{miembro.usuarioId === sello?.usuarioId ? ' (tú)' : ''}</Text>
      <Text selectable className="mt-1 text-[13px] text-text">{miembro.email}</Text>
      <Text className="mt-1 text-[13px] text-primary">{roles[miembro.rol]}</Text>
      {esAdmin && <View className="mt-2 gap-y-2">
        {!espacio?.esPersonal && miembro.usuarioId !== sello?.usuarioId && miembro.rol === 'MIEMBRO' && <Pressable
          accessibilityRole="button" accessibilityLabel={`Eliminar miembro: ${miembro.nombre}`}
          disabled={!permitido || bloqueado}
          accessibilityState={{ disabled: !permitido || bloqueado }}
          onPress={() => abrir({ tipo: 'quitar', miembro })}
          style={{ alignSelf: 'stretch', flexShrink: 0, minHeight: 48, borderWidth: 1, borderColor: '#E5B8B3', backgroundColor: '#FAE8E6', borderRadius: 12, paddingHorizontal: 12, justifyContent: 'center' }}>
          <Text style={{ color: '#8C2F28', fontSize: 14, fontWeight: '600' }}>Eliminar miembro</Text>
        </Pressable>}
        {!espacio?.esPersonal && miembro.usuarioId !== sello?.usuarioId && miembro.rol === 'ADMINISTRADOR' &&
          <Text className="text-[13px] leading-5 text-text">Para eliminar a esta persona, cambia primero su rol a miembro.</Text>}
        <Pressable accessibilityRole="button" accessibilityLabel={`Cambiar rol de ${miembro.nombre}`}
          style={{ opacity: !permitido || bloqueado || (miembro.rol === 'ADMINISTRADOR' && !puedeRetirarAdmin) ? 0.5 : 1 }}
          accessibilityState={{ disabled: !permitido || bloqueado || (miembro.rol === 'ADMINISTRADOR' && !puedeRetirarAdmin) }}
          disabled={!permitido || bloqueado || (miembro.rol === 'ADMINISTRADOR' && !puedeRetirarAdmin)}
          onPress={() => abrir({ tipo: 'rol', miembro, rol: miembro.rol === 'MIEMBRO' ? 'ADMINISTRADOR' : 'MIEMBRO' })}
          className="min-h-[48px] justify-center"><Text className="font-semibold text-primary">{miembro.rol === 'MIEMBRO' ? 'Hacer administrador' : 'Cambiar a miembro'}</Text></Pressable>
        {miembro.usuarioId === sello?.usuarioId && miembro.rol === 'ADMINISTRADOR' && !puedeRetirarAdmin
          && <Text accessibilityLiveRegion="polite" className="text-[13px] leading-5 text-text">{avisoAdministracion(totalAdministradores)}</Text>}
      </View>}
    </View>)}
    {data && data.datos.length === 0 && <Text className="mt-3 text-text">No hay miembros en esta página.</Text>}
    <View className="mt-2 flex-row flex-wrap items-center gap-x-4">
      {page > 1 && <Pressable accessibilityRole="button" accessibilityLabel="Página anterior de miembros" disabled={bloqueado}
        onPress={() => setPage(p => Math.max(1, p - 1))} className="min-h-[48px] justify-center"><Text className="font-semibold text-primary">Anterior</Text></Pressable>}
      {data && <Text className="text-[13px] text-text">Página {data.meta.pagina} de {Math.max(1, data.meta.totalPaginas)}</Text>}
      {data && data.meta.pagina < data.meta.totalPaginas && <Pressable accessibilityRole="button" accessibilityLabel="Página siguiente de miembros" disabled={bloqueado}
        onPress={() => setPage(p => p + 1)} className="min-h-[48px] justify-center"><Text className="font-semibold text-primary">Siguiente</Text></Pressable>}
    </View>
    {state.mensaje !== '' && <Text accessibilityLiveRegion="polite" className="mt-2 text-[14px] leading-5 text-text">{state.mensaje}</Text>}
    {!!espacio && !espacio.esPersonal && <Pressable accessibilityRole="button" accessibilityLabel="Abandonar espacio"
      style={{ opacity: bloqueado || query.isError || (espacio.miRol === 'ADMINISTRADOR' && !puedeRetirarAdmin) ? 0.5 : 1 }}
      disabled={bloqueado || query.isError || (espacio.miRol === 'ADMINISTRADOR' && !puedeRetirarAdmin)}
      accessibilityState={{ disabled: bloqueado || query.isError || (espacio.miRol === 'ADMINISTRADOR' && !puedeRetirarAdmin) }}
      onPress={() => abrir({ tipo: 'salir' })} className="mt-2 min-h-[48px] justify-center border-t border-secondary">
      <Text className="font-semibold text-[#8C2F28]">Abandonar espacio</Text>
    </Pressable>}
    {!!espacio && !espacio.esPersonal && espacio.miRol === 'ADMINISTRADOR' && !puedeRetirarAdmin
      && <Text accessibilityLiveRegion="polite" className="text-[13px] leading-5 text-text">{avisoAdministracion(totalAdministradores)}</Text>}
    {confirmacion && <Modal visible transparent animationType="fade" onRequestClose={() => { if (!state.pendiente) setConfirmacion(null); }}>
      <View className="flex-1 justify-center bg-black/40 px-5"><View accessibilityViewIsModal className="rounded-2xl bg-background p-5">
        <Text accessibilityRole="header" style={{ fontFamily: 'Georgia' }} className="text-[20px] text-primary">
          {confirmacion.tipo === 'rol' ? 'Cambiar rol' : confirmacion.tipo === 'salir' ? 'Abandonar espacio' : 'Eliminar miembro'}
        </Text>
        <Text className="mt-3 text-[15px] leading-6 text-text">
          {confirmacion.tipo === 'rol' ? `${confirmacion.miembro.nombre} tendrá el rol ${roles[confirmacion.rol].toLowerCase()}.`
            : confirmacion.tipo === 'salir' ? 'Perderás el acceso a los proyectos y tareas de este espacio.'
              : `${confirmacion.miembro.nombre} perderá el acceso al espacio. No se eliminarán su cuenta ni las tareas.`}
        </Text>
        <View className="mt-4 flex-row flex-wrap gap-4">
          <Pressable accessibilityRole="button" accessibilityLabel="Cancelar gestión de miembro" disabled={state.pendiente}
            onPress={() => setConfirmacion(null)} className="min-h-[48px] justify-center px-3"><Text className="font-semibold text-text">Cancelar</Text></Pressable>
          <Pressable accessibilityRole="button" accessibilityLabel="Confirmar gestión de miembro" disabled={state.pendiente}
            onPress={confirmar} className="min-h-[48px] justify-center rounded-xl bg-primary px-5">
            <Text className="font-semibold text-[#F7F8F5]">{state.pendiente ? 'Procesando…' : 'Confirmar'}</Text>
          </Pressable>
        </View>
      </View></View>
    </Modal>}
  </View>;
}
