import { useLayoutEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, Text, TextInput, View } from 'react-native';
import { useQueryClient } from '@tanstack/react-query';
import { crearEspacio, renombrarEspacio } from '../api/espacios';
import { ApiRequestError, mensajeDeError } from '../api/client';
import { useAuth } from '../auth/AuthContext';
import { actualizarCacheEspacio, validarNombreEspacio } from '../lib/espacios';
import { useGuardaContexto } from '../lib/useGuardaContexto';

/** Una instancia por apertura: cancelar no cancela la escritura ni borra otro borrador. */
export function NombreEspacioForm({ espacioId, nombreInicial = '', permitido = true, onCerrar, onDenegado }: {
  espacioId?: string;
  nombreInicial?: string;
  permitido?: boolean;
  onCerrar: () => void;
  onDenegado?: () => void;
}) {
  const [nombre, setNombre] = useState(nombreInicial);
  const [pendiente, setPendiente] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const enviando = useRef(false);
  const permisoActual = useRef(permitido);
  useLayoutEffect(() => { permisoActual.current = permitido; }, [permitido]);
  const montado = useRef(true);
  useLayoutEffect(() => {
    montado.current = true;
    return () => { montado.current = false; };
  }, []);
  const client = useQueryClient();
  const auth = useAuth();
  const guarda = useGuardaContexto(`${auth.usuario?.id}:${espacioId ?? 'crear'}`);
  const validacion = validarNombreEspacio(nombre);
  const guardar = async () => {
    if (enviando.current || !permisoActual.current || validacion) return;
    const sello = auth.capturarSesion();
    if (!sello || !auth.esSesionActual(sello)) return;
    const actual = guarda.capturar();
    if (!actual()) return;
    const sesionActual = () => auth.esSesionActual(sello);
    enviando.current = true;
    setPendiente(true);
    setError(null);
    try {
      const espacio = espacioId
        ? await renombrarEspacio(espacioId, nombre.trim())
        : await crearEspacio(nombre.trim());
      await actualizarCacheEspacio(client, espacio, sesionActual);
      if (sesionActual() && actual()) onCerrar();
    } catch (err) {
      if (!sesionActual()) return;
      if (err instanceof ApiRequestError && [403, 404].includes(err.statusCode)) onDenegado?.();
      if (actual()) setError(mensajeDeError(err));
    } finally {
      enviando.current = false;
      if (sesionActual() && montado.current) setPendiente(false);
    }
  };
  return (
    <View className="rounded-2xl border border-secondary bg-white px-5 py-5">
      <Text className="text-[15px] font-semibold text-text">{espacioId ? 'Editar nombre del espacio' : 'Crear espacio de equipo'}</Text>
      <Text className="mt-2 text-[13px] leading-5 text-text">{espacioId ? 'Solo cambia el nombre de este espacio, no tu perfil.' : 'Serás su administrador. Tendrá su propia Bandeja de entrada.'}</Text>
      <TextInput accessibilityLabel="Nombre del espacio" value={nombre} editable={!pendiente && permitido}
        onChangeText={(value) => { setNombre(value); setError(null); }} placeholder="Nombre del espacio"
        placeholderTextColor="#8A968E" className="mt-3 min-h-[48px] rounded-xl border border-secondary bg-background px-4 text-[15px] text-text" />
      {validacion ? <Text className="mt-2 text-[13px] text-text">{validacion}</Text> : null}
      {error ? <Text accessibilityLiveRegion="polite" className="mt-2 text-[13px] text-[#B3261E]">{error}</Text> : null}
      {!permitido ? <Text accessibilityLiveRegion="polite" className="mt-2 text-[13px] text-text">No hay permiso confirmado para editar. Actualiza el espacio para comprobar tu acceso.</Text> : null}
      <View className="mt-3 flex-row gap-3">
        <Pressable accessibilityRole="button" onPress={onCerrar} className="flex-1 items-center justify-center rounded-xl border border-secondary px-3 py-3">
          <Text className="font-semibold text-text">Cancelar</Text>
        </Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel={espacioId ? 'Guardar nombre' : 'Crear espacio'}
          disabled={!!validacion || pendiente || !permitido} onPress={() => void guardar()}
          className={`flex-1 items-center justify-center rounded-xl bg-primary px-3 py-3 ${validacion || pendiente || !permitido ? 'opacity-60' : ''}`}>
          {pendiente ? <ActivityIndicator color="#F7F8F5" /> : <Text className="font-semibold text-[#F7F8F5]">{espacioId ? 'Guardar nombre' : 'Crear espacio'}</Text>}
        </Pressable>
      </View>
    </View>
  );
}
