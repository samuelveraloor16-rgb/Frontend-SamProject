import { useRef, useState } from 'react';
import { Pressable, Text, TextInput, View } from 'react-native';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { crearSubtarea, type CrearSubtareaInput } from '../api/tareas';
import { mensajeDeError } from '../api/client';
import { SelectorEtiquetasTarea } from './SelectorEtiquetasTarea';
import { SelectorResponsableTarea } from './SelectorResponsableTarea';
import { FechaLimiteField } from './FechaLimiteField';
import { PickerModal } from './PickerModal';
import { PrioridadBadge, PRIORIDAD_ORDEN } from './PrioridadBadge';
import { entradaAIso } from '../lib/fechaEntrada';
import type { PrioridadTarea, Tarea } from '../api/types';
import { accesoDenegado, clavesInvalidacionTrasEditarTarea, resultadoIncierto } from '../lib/accionesProyecto';
import { invalidarClaves } from '../lib/cacheTareas';
import { useGuardaContexto } from '../lib/useGuardaContexto';
import { getTokenVersion } from '../api/tokenStorage';

type Props = { tareaId: string; proyectoId: string; espacioId: string; disabled: boolean;
  onInicio: () => (() => void) | null; onAccesoPerdido: () => void };
type Envio = { tareaId: string; proyectoId: string; espacioId: string; input: CrearSubtareaInput;
  version: number; vigente: () => boolean; terminar: () => void };

/** Un solo nivel; el padre y el espacio nunca proceden de campos editables. */
export function CrearSubtareaForm({ tareaId, proyectoId, espacioId, disabled, onInicio, onAccesoPerdido }: Props) {
  const client = useQueryClient();
  const contexto = useGuardaContexto(`${tareaId}:${proyectoId}:${espacioId}`);
  const [titulo, setTitulo] = useState('');
  const [etiquetas, setEtiquetas] = useState<string[]>([]);
  const [responsable, setResponsable] = useState<Tarea['responsable']>(null);
  const [prioridad, setPrioridad] = useState<PrioridadTarea>('MEDIA');
  const [fechaLimite, setFechaLimite] = useState('');
  const [elegirPrioridad, setElegirPrioridad] = useState(false);
  const [mensaje, setMensaje] = useState<string | null>(null);
  const [incierto, setIncierto] = useState(false);
  const [etiquetaPendiente, setEtiquetaPendiente] = useState(false);
  const ocupado = useRef(false);
  const crear = useMutation({
    mutationFn: async (op: Envio) => {
      const creada = await crearSubtarea(op.tareaId, op.input);
      if (!creada?.id || creada.proyectoId !== op.proyectoId || creada.tareaPadreId !== op.tareaId) throw new Error('No se pudo verificar la subtarea creada.');
      return creada;
    },
    onSuccess: (_tarea, op) => {
      invalidarClaves(client, clavesInvalidacionTrasEditarTarea(op));
      if (op.version !== getTokenVersion() || op.tareaId !== tareaId || op.proyectoId !== proyectoId || op.espacioId !== espacioId) return;
      if (!op.vigente()) {
        // Volver a la misma pantalla no convierte esta intención confirmada en otra alta.
        setIncierto(true); setMensaje('Subtarea creada. Actualiza la tarea. Para añadir otra, vuelve a abrir su detalle.'); return;
      }
      setTitulo(''); setEtiquetas([]); setResponsable(null); setPrioridad('MEDIA'); setFechaLimite(''); setMensaje('Subtarea creada.');
    },
    onError: (error, op) => {
      if (op.version !== getTokenVersion() || op.tareaId !== tareaId || op.proyectoId !== proyectoId || op.espacioId !== espacioId) return;
      // Incluso fuera de foco una respuesta incierta bloquea repetir esa misma intención.
      if (resultadoIncierto(error)) {
        setIncierto(true);
        setMensaje('No se pudo confirmar si se creó. Actualiza la tarea y revisa las subtareas antes de volver a abrir el formulario. No se reenviará automáticamente.');
        return;
      }
      if (!op.vigente()) return;
      if (accesoDenegado(error)) { onAccesoPerdido(); return; }
      setMensaje(mensajeDeError(error));
    },
    onSettled: (_data, _error, op) => { ocupado.current = false; op.terminar(); },
  });
  const bloqueado = disabled || crear.isPending || etiquetaPendiente || incierto;
  const fechaIso = fechaLimite.trim() ? entradaAIso(fechaLimite) : null;
  const fechaInvalida = fechaLimite.trim() !== '' && fechaIso === null;
  const puedeCrear = !bloqueado && titulo.trim().length > 0 && titulo.trim().length <= 200 && !fechaInvalida;
  const enviar = () => {
    if (!puedeCrear || ocupado.current) return;
    const captura = contexto.capturar();
    const version = getTokenVersion();
    const vigente = () => version === getTokenVersion() && captura();
    if (!vigente()) return;
    const terminar = onInicio();
    if (!terminar) return;
    ocupado.current = true; setMensaje(null);
    const input: CrearSubtareaInput = { titulo: titulo.trim(), etiquetas: [...etiquetas], responsableId: responsable?.id ?? null };
    if (prioridad !== 'MEDIA') input.prioridad = prioridad;
    if (fechaIso) input.fechaLimite = fechaIso;
    crear.mutate({ tareaId, proyectoId, espacioId, input, version, vigente, terminar });
  };
  return <View className="mt-4">
    <TextInput accessibilityLabel="Título de la nueva subtarea" value={titulo} onChangeText={setTitulo}
      editable={!bloqueado} maxLength={200} placeholder="Añadir subtarea…" placeholderTextColor="#8A968E"
      className="mb-3 min-h-[48px] rounded-xl border border-secondary bg-background px-4 text-[15px] text-text" />
    <Text className="mb-1.5 text-[13px] font-semibold text-text">Prioridad</Text>
    <Pressable accessibilityRole="button" accessibilityLabel="Prioridad de la subtarea" disabled={bloqueado}
      onPress={() => setElegirPrioridad(true)} className="mb-4 min-h-[48px] justify-center rounded-xl border border-secondary px-4">
      <PrioridadBadge prioridad={prioridad} />
    </Pressable>
    <PickerModal<PrioridadTarea> visible={elegirPrioridad && !bloqueado} titulo="Prioridad de la subtarea"
      opciones={PRIORIDAD_ORDEN.map(p => ({ valor:p, etiqueta:{ BAJA:'Baja', MEDIA:'Media', ALTA:'Alta', URGENTE:'Urgente' }[p] }))}
      valor={prioridad} onSeleccionar={p => { if (p && !bloqueado) setPrioridad(p); }} onCerrar={() => setElegirPrioridad(false)} mostrarLimpiar={false} />
    <FechaLimiteField value={fechaLimite} onChange={setFechaLimite} disabled={bloqueado} />
    {fechaInvalida ? <Text accessibilityLiveRegion="polite" className="mb-3 text-[#8C2F28]">Elige una fecha límite válida.</Text> : null}
    <SelectorResponsableTarea key={`${tareaId}:${proyectoId}:${espacioId}`} proyectoId={proyectoId} espacioId={espacioId}
      valor={responsable} onSeleccionar={setResponsable} disabled={bloqueado} />
    <SelectorEtiquetasTarea key={`${tareaId}:${proyectoId}:${espacioId}`} proyectoId={proyectoId} espacioId={espacioId}
      seleccionadas={etiquetas} onSeleccionar={setEtiquetas} disabled={bloqueado} onAccesoPerdido={onAccesoPerdido}
      onInicio={() => {
        if (ocupado.current || bloqueado) return null;
        const terminar = onInicio();
        if (!terminar) return null;
        ocupado.current = true; setEtiquetaPendiente(true);
        return () => { ocupado.current = false; setEtiquetaPendiente(false); terminar(); };
      }} />
    <Pressable accessibilityRole="button" accessibilityLabel="Añadir subtarea" disabled={!puedeCrear}
      accessibilityState={{ disabled: !puedeCrear, busy: crear.isPending }} onPress={enviar}
      className="min-h-[48px] items-center justify-center rounded-xl bg-primary px-4">
      <Text className="font-semibold text-[#F7F8F5]">{crear.isPending ? 'Creando subtarea…' : 'Añadir subtarea'}</Text>
    </Pressable>
    {mensaje ? <Text accessibilityLiveRegion="polite" className="mt-2 text-text">{mensaje}</Text> : null}
    {incierto ? <Pressable accessibilityRole="button" onPress={() => void client.invalidateQueries({ queryKey: ['tarea', tareaId] })} className="min-h-[48px] justify-center"><Text className="font-semibold text-primary">Actualizar tarea</Text></Pressable> : null}
  </View>;
}
