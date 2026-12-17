import { useEffect, useRef, useState } from 'react';
import { Alert, Pressable, Text, View } from 'react-native';
import { useIsFocused } from '@react-navigation/native';
import { useInfiniteQuery, useQueryClient } from '@tanstack/react-query';
import * as Sharing from 'expo-sharing';
import { uuid } from 'expo';
import { useAuth } from '../auth/AuthContext';
import { getToken } from '../api/tokenStorage';
import { ApiRequestError, textoDeErrorSeguro } from '../api/client';
import { crearIntencionEliminarAdjunto } from '../api/adjuntosTransferencia';
import { puedeEliminarAdjunto, type Adjunto } from '../api/adjuntos';
import { prepararDescargaAdjunto, seleccionarIntencionAdjunto } from '../lib/expoAdjuntos';
import { adjuntosDenegados, adjuntosKey, adjuntosLecturaOptions, mensajeAdjuntos } from '../lib/adjuntosLectura';
import { PrimaryButton } from './PrimaryButton';

type Props = { tareaId: string; rolActual: 'ADMINISTRADOR' | 'MIEMBRO' | null; archivado: boolean };
export function AdjuntosSection({ tareaId, rolActual, archivado }: Props) {
  const auth = useAuth(), sello = auth.capturarSesion(), focused = useIsFocused();
  const [abierto, setAbierto] = useState(false);
  const sesion = sello ? `${sello.usuarioId}:${sello.generation}:${sello.tokenVersion}` : '';
  return <View className="my-4">
    <Text className="mb-3 text-[16px] font-semibold text-primary">Adjuntos</Text>
    {!abierto ? <PrimaryButton titulo="Consultar adjuntos" onPress={() => setAbierto(true)} />
      : focused && sello ? <AdjuntosLectura key={`${tareaId}:${sesion}`} tareaId={tareaId} sesion={sesion} usuarioId={sello.usuarioId}
        rolActual={rolActual} archivado={archivado} vigente={() => auth.esSesionActual(sello)} /> : null}
  </View>;
}
export function AdjuntosLectura({ tareaId, sesion, usuarioId, rolActual, archivado, vigente }: Props & { sesion: string; usuarioId: string; vigente: () => boolean }) {
  const client = useQueryClient(), [denegado, setDenegado] = useState(false);
  const [ocupado, setOcupado] = useState<string | null>(null), [mensaje, setMensaje] = useState<string | null>(null);
  const ciclo = useRef(new AbortController());
  useEffect(() => () => ciclo.current.abort(), []);
  const query = useInfiniteQuery({ ...adjuntosLecturaOptions(tareaId, sesion, vigente, () => setDenegado(true)), enabled: !denegado });
  const sinAcceso = denegado || adjuntosDenegados(query.error);
  useEffect(() => { if (sinAcceso) client.removeQueries({ queryKey: adjuntosKey(tareaId, sesion), exact: true }); }, [client, sinAcceso, tareaId, sesion]);
  const cargando = query.isFetching;
  const mostrar = !sinAcceso && !query.isError && !query.isPending && (!cargando || query.isFetchingNextPage);
  const rows = mostrar ? query.data?.pages.flatMap(p => p.datos) ?? [] : [];
  const contexto = () => { const jwt = getToken(); if (!jwt) throw new Error('La sesión ya no está disponible.'); return { jwt, signal: ciclo.current.signal, vigente }; };
  const errorVisible = (e: unknown) => e instanceof ApiRequestError ? textoDeErrorSeguro(e.mensajes.join('\n')) : 'No se pudo completar la operación.';
  const refrescar = async () => client.resetQueries({ queryKey: adjuntosKey(tareaId, sesion), exact: true });
  const adjuntar = async () => {
    if (ocupado || archivado) return; setMensaje(null); setOcupado('carga');
    let intencion: Awaited<ReturnType<typeof seleccionarIntencionAdjunto>> = null;
    try { intencion = await seleccionarIntencionAdjunto(tareaId, contexto()); if (!intencion) return; await intencion.enviar(); await refrescar(); setMensaje('Archivo recibido. Se analizará antes de estar disponible.'); }
    catch (e) { setMensaje(errorVisible(e)); } finally { intencion?.descartar(); setOcupado(null); }
  };
  const abrir = async (a: Adjunto) => {
    if (ocupado || a.estado !== 'LISTO') return; setMensaje(null); setOcupado(a.id);
    let temporal: Awaited<ReturnType<typeof prepararDescargaAdjunto>> | null = null;
    try { temporal = await prepararDescargaAdjunto(a, contexto()); if (!await Sharing.isAvailableAsync()) throw new Error();
      await temporal.usar((uri, mime) => Sharing.shareAsync(uri, { mimeType: mime, dialogTitle: 'Abrir o guardar adjunto' }));
    } catch (e) { setMensaje(errorVisible(e)); } finally { temporal?.limpiar(); setOcupado(null); }
  };
  const confirmarEliminar = (a: Adjunto) => Alert.alert('¿Eliminar adjunto?', `Se solicitará la eliminación de «${a.nombreArchivo}». Dejará de aparecer cuando el servidor acepte la solicitud.`, [
    { text: 'Cancelar', style: 'cancel' }, { text: 'Eliminar adjunto', style: 'destructive', onPress: () => void eliminar(a) },
  ]);
  const eliminar = async (a: Adjunto) => {
    if (ocupado) return; setMensaje(null); setOcupado(a.id);
    try { const enviar = crearIntencionEliminarAdjunto(a.id, uuid.v4()); await enviar(contexto()); await refrescar(); setMensaje('El servidor aceptó la eliminación del adjunto.'); }
    catch (e) { setMensaje(errorVisible(e)); } finally { setOcupado(null); }
  };
  return <View>
    {!archivado ? <PrimaryButton titulo="Adjuntar archivo" cargando={ocupado === 'carga'} deshabilitado={!!ocupado} onPress={() => void adjuntar()} /> : null}
    {rows.map(a => <View key={a.id} className="border-b border-secondary py-3">
      <Text className="text-[14px] font-semibold leading-5 text-text">{a.nombreArchivo}</Text>
      <Text className="text-[14px] leading-5 text-text">{a.tamanoBytes} bytes · {{ ANALIZANDO: 'En análisis', LISTO: 'Listo', RECHAZADO: 'Rechazado' }[a.estado]}</Text>
      <View className="mt-2 flex-row flex-wrap gap-2">
        {a.estado === 'LISTO' ? <Pressable accessibilityRole="button" disabled={!!ocupado} onPress={() => void abrir(a)} className="rounded-full border border-primary px-4 py-2"><Text className="font-semibold text-primary">Abrir o guardar</Text></Pressable> : null}
        {puedeEliminarAdjunto(a, usuarioId, rolActual, archivado) ? <Pressable accessibilityRole="button" disabled={!!ocupado} onPress={() => confirmarEliminar(a)} className="rounded-full border border-[#B3261E] px-4 py-2"><Text className="font-semibold text-[#B3261E]">Eliminar</Text></Pressable> : null}
      </View>
    </View>)}
    {mensaje ? <Text accessibilityLiveRegion="polite" className="my-3 text-[14px] leading-5 text-text">{mensaje}</Text> : null}
    {sinAcceso || query.isError ? <Text accessibilityLiveRegion="polite" className="mb-3 text-[14px] leading-5 text-text">{mensajeAdjuntos(query.error)}</Text>
      : query.isPending || cargando ? <Text accessibilityLiveRegion="polite" className="mb-3 text-[14px] text-text">Consultando adjuntos…</Text>
        : rows.length === 0 ? <Text className="mb-3 text-[14px] text-text">No hay adjuntos visibles en esta tarea.</Text> : null}
    {!sinAcceso ? <PrimaryButton titulo={query.isError ? 'Reintentar consulta' : 'Actualizar adjuntos'} cargando={cargando}
      onPress={() => { if (!cargando) void client.resetQueries({ queryKey: adjuntosKey(tareaId, sesion), exact: true }); }} /> : null}
    {!sinAcceso && !query.isError && query.hasNextPage ? <PrimaryButton titulo="Consultar más adjuntos" deshabilitado={cargando}
      onPress={() => { if (!cargando) void query.fetchNextPage({ cancelRefetch: false }); }} /> : null}
  </View>;
}
