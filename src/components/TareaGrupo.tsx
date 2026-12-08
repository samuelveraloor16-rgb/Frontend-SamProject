import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import type { EstadoTarea, Tarea } from '../api/types';
import type { FilaTarea, GrupoTarea } from '../lib/jerarquiaTareas';
import { TareaItem } from './TareaItem';

type Acciones = {
  onAbrir: (tareaId: string) => void;
  onCambiarEstado: (tarea: FilaTarea, siguiente: EstadoTarea) => void;
  soloLectura?: boolean;
};

/** La expansión es local a la fila/contexto, sin consultas ni métricas nuevas. */
export function TareaGrupo({ grupo, filtradas = false, ...acciones }: Acciones & { grupo: GrupoTarea; filtradas?: boolean }) {
  const [expandida, setExpandida] = useState(false);
  const { padre, hijos } = grupo;
  const tieneHijos = padre.subtareas > 0 || hijos.length > 0;
  return (
    <View className="mb-2">
      <TareaItem tarea={padre} {...acciones} onAbrir={() => acciones.onAbrir(padre.id)} />
      {tieneHijos ? (
        <>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`${expandida ? 'Contraer' : 'Expandir'} subtareas de ${padre.titulo}`}
            accessibilityState={{ expanded: expandida }}
            testID={`subtareas-expandir-${padre.id}`}
            onPress={() => setExpandida((valor) => !valor)}
            className="min-h-[48px] justify-center px-4"
          >
            <Text className="text-[13px] font-semibold text-primary">
              {expandida ? '▾ Ocultar subtareas' : '▸ Mostrar subtareas'}
              {filtradas ? ` · ${hijos.length} coincidencias cargadas` : ''}
            </Text>
          </Pressable>
          {expandida ? (
            <View className="ml-4 border-l-2 border-secondary pl-3" testID={`subtareas-${padre.id}`}>
              <Text className="mb-2 text-[12px] leading-4 text-text">
                {filtradas ? 'Coincidencias cargadas con los filtros actuales' : 'Subtareas cargadas'}: {hijos.length}.
                {' '}Puede haber otras en páginas no cargadas. Consulta el detalle del padre para ver sus subtareas.
              </Text>
              {hijos.map((hijo) => (
                <TareaItem key={hijo.id} tarea={hijo} {...acciones} onAbrir={() => acciones.onAbrir(hijo.id)} />
              ))}
              <Pressable accessibilityRole="button" onPress={() => acciones.onAbrir(padre.id)} className="min-h-[48px] justify-center">
                <Text className="text-[13px] font-semibold text-primary">Ver detalle del padre</Text>
              </Pressable>
            </View>
          ) : null}
        </>
      ) : null}
    </View>
  );
}

/** Coincidencias cuyo padre no llegó en esta página/filtro: no son raíces. */
export function SubtareasSinPadre({ tareas, ...acciones }: Acciones & { tareas: Tarea[] }) {
  if (!tareas.length) return null;
  return (
    <View className="mb-4 border-l-2 border-secondary pl-3" testID="subtareas-sin-padre">
      <Text className="mb-2 text-[13px] leading-5 text-text">
        Subtareas con padre fuera de los resultados cargados. El padre puede estar en otra página o no coincidir con los filtros.
      </Text>
      {tareas.map((tarea) => (
        <View key={tarea.id}>
          <TareaItem tarea={tarea} {...acciones} onAbrir={() => acciones.onAbrir(tarea.id)} />
          <Pressable accessibilityRole="button" accessibilityLabel={`Ver tarea padre de ${tarea.titulo}`}
            onPress={() => acciones.onAbrir(tarea.tareaPadreId!)} className="min-h-[48px] justify-center">
            <Text className="text-[13px] font-semibold text-primary">Ver tarea padre</Text>
          </Pressable>
        </View>
      ))}
    </View>
  );
}
