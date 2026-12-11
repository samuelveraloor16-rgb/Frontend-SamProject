import { useRef, useState } from 'react';
import { Alert, Pressable, Text, View } from 'react-native';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { actualizarProyecto, archivarProyecto, type ActualizarProyectoInput } from '../api/proyectos';
import { mensajeDeError } from '../api/client';
import type { Proyecto } from '../api/types';
import { borradorProyecto, cambiosProyecto } from '../lib/edicionProyecto';
import { resultadoIncierto } from '../lib/accionesProyecto';
import { useGuardaContexto } from '../lib/useGuardaContexto';
import { FormField } from './FormField';
import { SelectorMiembrosProyecto } from './SelectorMiembrosProyecto';
import { getTokenVersion } from '../api/tokenStorage';

type Operacion = { id: string; espacioId: string; vigente: () => boolean; cambios?: ActualizarProyectoInput; archivado?: boolean };

export function GestionProyecto({ proyecto }: { proyecto: Proyecto }) {
  const queryClient = useQueryClient();
  const version = getTokenVersion();
  const contexto = useGuardaContexto(`${proyecto.id}:${version}`);
  const [editando, setEditando] = useState(false);
  const [borrador, setBorrador] = useState(() => borradorProyecto(proyecto));
  const [incierto, setIncierto] = useState(false);
  const [mensaje, setMensaje] = useState<string | null>(null);
  const [miembros, setMiembros] = useState(proyecto.miembros);
  const [miembrosModificados, setMiembrosModificados] = useState(false);
  const ocupado = useRef(false);
  const { cambios, error } = cambiosProyecto(proyecto, borrador);
  if (miembrosModificados) cambios.miembros = miembros.map(m => m.id);

  const operacion = useMutation({
    mutationFn: (op: Operacion) => op.archivado === undefined
      ? actualizarProyecto(op.id, op.cambios!) : archivarProyecto(op.id, op.archivado),
    onSuccess: async (_p, op) => {
      await Promise.all([['proyecto', op.id], ['proyectos'], ['tareas'], ['progreso', op.id], ['calendario', op.espacioId]].map(queryKey => queryClient.invalidateQueries({ queryKey })));
      if (op.vigente()) { setEditando(false); setMensaje(op.archivado === undefined ? 'Cambios guardados.' : op.archivado ? 'Proyecto archivado.' : 'Proyecto desarchivado.'); }
    },
    onError: (e, op) => {
      void queryClient.invalidateQueries({ queryKey: ['proyecto', op.id] });
      void queryClient.invalidateQueries({ queryKey: ['proyectos'] });
      if (!op.vigente()) return;
      if (resultadoIncierto(e)) { setIncierto(true); setMensaje('No se pudo confirmar el resultado. Vuelve al proyecto y actualiza antes de intentarlo otra vez.'); }
      else setMensaje(mensajeDeError(e));
    },
    onSettled: () => { ocupado.current = false; },
  });
  const enviar = (op: Operacion) => {
    if (ocupado.current || incierto || !op.vigente()) return;
    ocupado.current = true;
    setMensaje(null);
    operacion.mutate(op);
  };
  const base = () => { const vigente = contexto.capturar(); return { id: proyecto.id, espacioId: proyecto.espacioId, vigente: () => version === getTokenVersion() && vigente() }; };
  const confirmarArchivo = () => {
    const op = { ...base(), archivado: !proyecto.archivado };
    Alert.alert(op.archivado ? '¿Archivar proyecto?' : '¿Desarchivar proyecto?', op.archivado ? 'Sus tareas quedarán en solo lectura hasta desarchivarlo.' : 'Las tareas volverán a estar disponibles para edición.', [
      { text: 'Cancelar', style: 'cancel' },
      { text: op.archivado ? 'Archivar' : 'Desarchivar', onPress: () => enviar(op) },
    ]);
  };
  if (proyecto.esBandejaDeEntrada) return null;
  return <View className="mb-4 rounded-xl border border-secondary bg-white px-4 py-4">
    {!proyecto.archivado && !editando ? <Pressable accessibilityRole="button" accessibilityLabel="Editar proyecto" disabled={operacion.isPending || incierto} onPress={() => { setBorrador(borradorProyecto(proyecto)); setMiembros(proyecto.miembros); setMiembrosModificados(false); setEditando(true); setMensaje(null); }} className="min-h-[48px] justify-center"><Text className="font-semibold text-primary">Editar proyecto</Text></Pressable> : null}
    {editando && !proyecto.archivado ? <View>
      <FormField label="Nombre del proyecto" accessibilityLabel="Nombre del proyecto" value={borrador.nombre} maxLength={120} onChangeText={nombre => setBorrador(b => ({ ...b, nombre }))} />
      <FormField label="Descripción" accessibilityLabel="Descripción del proyecto" value={borrador.descripcion} maxLength={2000} multiline onChangeText={descripcion => setBorrador(b => ({ ...b, descripcion }))} />
      <FormField label="Inicio (AAAA-MM-DD)" accessibilityLabel="Fecha de inicio del proyecto" value={borrador.fechaInicio} onChangeText={fechaInicio => setBorrador(b => ({ ...b, fechaInicio }))} />
      <FormField label="Fin (AAAA-MM-DD)" accessibilityLabel="Fecha de fin del proyecto" value={borrador.fechaFin} onChangeText={fechaFin => setBorrador(b => ({ ...b, fechaFin }))} />
      <SelectorMiembrosProyecto espacioId={proyecto.espacioId} valor={miembros} disabled={operacion.isPending || incierto} confirmarQuitar onChange={personas => { setMiembros(personas); setMiembrosModificados(true); }} />
      {error ? <Text accessibilityLiveRegion="polite" className="mb-2 text-[#8C2F28]">{error}</Text> : null}
      <Pressable accessibilityRole="button" accessibilityState={{ disabled: !!error || !Object.keys(cambios).length || operacion.isPending || incierto }} disabled={!!error || !Object.keys(cambios).length || operacion.isPending || incierto} onPress={() => enviar({ ...base(), cambios })} className="min-h-[48px] justify-center"><Text className="font-semibold text-primary">Guardar proyecto</Text></Pressable>
      <Pressable accessibilityRole="button" disabled={operacion.isPending} onPress={() => setEditando(false)} className="min-h-[48px] justify-center"><Text className="text-text">Cancelar edición</Text></Pressable>
    </View> : null}
    {!editando ? <Pressable accessibilityRole="button" accessibilityLabel={proyecto.archivado ? 'Desarchivar proyecto' : 'Archivar proyecto'} disabled={operacion.isPending || incierto} onPress={confirmarArchivo} className="min-h-[48px] justify-center"><Text className="font-semibold text-primary">{proyecto.archivado ? 'Desarchivar proyecto' : 'Archivar proyecto'}</Text></Pressable> : null}
    {mensaje ? <Text accessibilityLiveRegion="polite" className="mt-2 text-text">{mensaje}</Text> : null}
  </View>;
}
