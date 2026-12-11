import { useCallback, useEffect, useMemo } from 'react';
import { AppState } from 'react-native';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import { useQuery } from '@tanstack/react-query';
import { useAuth } from '../auth/AuthContext';
import { listarInvitaciones, type BandejaInvitaciones } from '../api/invitaciones';
import { invitacionesKey, OperacionInvitacion } from '../lib/invitaciones';

export function useSesionInvitaciones() {
  const { capturarSesion, esSesionActual } = useAuth(), captured = capturarSesion();
  const usuarioId = captured?.usuarioId, generation = captured?.generation, tokenVersion = captured?.tokenVersion;
  const sello = useMemo(() => usuarioId !== undefined && generation !== undefined && tokenVersion !== undefined
    ? { usuarioId, generation, tokenVersion } : null, [usuarioId, generation, tokenVersion]);
  const vigente = useCallback(() => esSesionActual(sello), [esSesionActual, sello]);
  return { sello, vigente };
}
export function useListaInvitaciones(bandeja: BandejaInvitaciones, page = 1, pageSize = 20) {
  const { sello, vigente } = useSesionInvitaciones();
  const query = useQuery({ queryKey: [...(sello ? invitacionesKey(sello) : ['invitaciones', 'sin-sesion']), bandeja, page, pageSize],
    enabled: !!sello && vigente(), retry: false, staleTime: 0, gcTime: 0,
    queryFn: async ({ signal }) => {
      if (!vigente()) throw new Error('Sesión no vigente.');
      const data = await listarInvitaciones(bandeja, page, pageSize, signal);
      if (!vigente()) throw new Error('Sesión no vigente.');
      return data;
    } });
  const navigation = useNavigation();
  const { refetch } = query;
  useFocusEffect(useCallback(() => {
    if (vigente()) void refetch();
    const sub = AppState.addEventListener('change', state => {
      if (state === 'active' && navigation.isFocused() && vigente()) void refetch();
    });
    return () => sub.remove();
  }, [refetch, vigente, navigation]));
  return { ...query, sello, vigente };
}
export function useOperacionInvitacion(vigente: () => boolean) {
  const navigation = useNavigation();
  const operation = useMemo(() => new OperacionInvitacion(() => navigation.isFocused() && vigente()), [vigente, navigation]);
  useEffect(() => { operation.activar(); return operation.cancelar; }, [operation]);
  return operation;
}
