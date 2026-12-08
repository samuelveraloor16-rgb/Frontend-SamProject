import { useCallback, useRef, useState, type ComponentRef } from 'react';
import { ActivityIndicator, Pressable, Text, TextInput, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { crearTareaRapida } from '../api/tareas';
import { mensajeDeError } from '../api/client';
import { accesoDenegado, clavesInvalidacionTrasCrearTareaRapida, crearGuardaEnvio,
  mensajeErrorEscritura, resultadoIncierto, validarTituloTarea } from '../lib/accionesProyecto';
import { invalidarClaves } from '../lib/cacheTareas';
import { useGuardaContexto } from '../lib/useGuardaContexto';

/** Captura individual, siempre fuera del scroll. El host la identifica por espacio. */
export function CapturaBandeja({ espacioId, habilitada, onAccesoPerdido }: {
  espacioId: string;
  habilitada: boolean;
  onAccesoPerdido: () => void;
}) {
  const cache = useQueryClient();
  const contexto = useGuardaContexto(`captura-bandeja:${espacioId}`);
  const input = useRef<ComponentRef<typeof TextInput>>(null);
  const [guarda] = useState(crearGuardaEnvio);
  const borrador = useRef({ titulo: '', revision: 0 });
  const bloqueo = useRef(false);
  const revisionConfirmada = useRef<number | null>(null);
  const [titulo, setTitulo] = useState('');
  const [revision, setRevision] = useState(0);
  const [mensaje, setMensaje] = useState('');
  const [incierto, setIncierto] = useState(false);
  const [confirmadaRevision, setConfirmadaRevision] = useState<number | null>(null);

  // Nunca reenfocar al entrar/regresar, ni desde callbacks o renderizaciones.
  // submitBehavior mantiene el teclado solo cuando la persona sigue capturando.
  useFocusEffect(useCallback(() => () => input.current?.blur(), []));

  const guardar = useMutation({
    retry: false,
    mutationFn: (op: { titulo: string; espacioId: string; revision: number; vigente: () => boolean }) =>
      crearTareaRapida(op.titulo.trim(), op.espacioId),
    onSuccess: (_tarea, op) => {
      invalidarClaves(cache, clavesInvalidacionTrasCrearTareaRapida());
      guarda.liberar();
      if (!contexto.montada()) return;
      // Incluso tras salir/volver, no ofrecer reenviar la captura ya confirmada.
      revisionConfirmada.current = op.revision;
      setConfirmadaRevision(op.revision);
      if (!op.vigente()) return;
      setMensaje('Tarea agregada a Bandeja. La lista conserva tus filtros.');
      if (borrador.current.revision === op.revision) {
        borrador.current = { titulo: '', revision: op.revision + 1 };
        setTitulo('');
        setRevision(op.revision + 1);
      }
    },
    onError: (error) => {
      guarda.liberar();
      if (!contexto.montada()) return;
      // La denegación y la incertidumbre no dejan de ser autoritativas por abrir detalle.
      if (accesoDenegado(error)) {
        bloqueo.current = true;
        onAccesoPerdido();
        return;
      }
      if (resultadoIncierto(error)) {
        bloqueo.current = true;
        setIncierto(true);
        invalidarClaves(cache, clavesInvalidacionTrasCrearTareaRapida());
      }
      setMensaje(mensajeErrorEscritura(error, mensajeDeError(error)));
    },
  });

  const bloqueado = !habilitada || !!validarTituloTarea(titulo) || guardar.isPending ||
    incierto || confirmadaRevision === revision;
  const enviar = () => {
    if (bloqueado || bloqueo.current || validarTituloTarea(borrador.current.titulo) ||
      revisionConfirmada.current === borrador.current.revision) return;
    const vigente = contexto.capturar();
    if (!vigente()) return;
    guarda.intentar(() => {
      setMensaje('');
      guardar.mutate({ ...borrador.current, espacioId, vigente });
    });
  };

  return (
    <View testID="bandeja-captura" className="border-b border-secondary px-4 py-2">
      <View className="flex-row items-center gap-2">
        <TextInput
          ref={input}
          testID="bandeja-captura-titulo"
          accessibilityLabel="Nueva tarea"
          placeholder="Nueva tarea"
          placeholderTextColor="#5A6660"
          value={titulo}
          editable={habilitada}
          maxLength={200}
          onChangeText={(texto) => {
            borrador.current = { titulo: texto, revision: borrador.current.revision + 1 };
            setTitulo(texto);
            setRevision(borrador.current.revision);
          }}
          onSubmitEditing={enviar}
          returnKeyType="done"
          submitBehavior="submit"
          className="min-h-[48px] min-w-0 flex-1 rounded-xl border border-secondary bg-white px-3 text-[15px] text-text"
        />
        <Pressable
          testID="bandeja-captura-agregar"
          accessibilityRole="button"
          accessibilityLabel="Agregar tarea a Bandeja"
          accessibilityState={{ disabled: bloqueado, busy: guardar.isPending }}
          disabled={bloqueado}
          onPress={enviar}
          className={`min-h-[48px] items-center justify-center rounded-xl bg-primary px-3 ${bloqueado ? 'opacity-50' : ''}`}
        >
          {guardar.isPending ? <ActivityIndicator color="#F7F8F5" /> :
            <Text className="text-[14px] font-semibold text-[#F7F8F5]">Agregar</Text>}
        </Pressable>
      </View>
      {mensaje ? <Text accessibilityLiveRegion="polite" className="mt-1 text-[12px] leading-4 text-text">{mensaje}</Text> : null}
      {incierto ? <Text className="mt-1 text-[12px] leading-4 text-text">
        Comprueba la lista actualizada antes de crear otra tarea. Esta captura no se reenviará.
      </Text> : null}
      {confirmadaRevision === revision ? <Text className="mt-1 text-[12px] leading-4 text-text">
        Esta captura ya se guardó. Escribe una nueva tarea para continuar.
      </Text> : null}
    </View>
  );
}
