import { useLayoutEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useInfiniteQuery } from '@tanstack/react-query';
import { listarProyectos } from '../api/proyectos';
import { mensajeDeError } from '../api/client';
import { useEspacios } from '../hooks/useEspacios';
import { accesoDenegado } from '../lib/accionesProyecto';
import { proyectosSeleccionables } from '../lib/capturaRapida';
import { PickerModal } from './PickerModal';
import { colors } from '../theme/colors';

type Props = {
  espacioId: string | null;
  proyectoId: string | null;
  onEspacio: (id: string | null) => void;
  onProyecto: (id: string | null) => void;
  disabled?: boolean;
  onAccesoPerdido?: () => void;
};

/**
 * Destino obligatorio de la captura: espacio y proyecto se eligen, nunca se
 * deducen del texto ni de un valor por defecto. Reutiliza el listado y la
 * paginación existentes; solo ofrece proyectos no archivados.
 *
 * El proyecto depende del espacio elegido: al cambiarlo se retira la selección
 * y una respuesta tardía del espacio anterior no puede seleccionar nada.
 */
export function SelectorDestinoCaptura({
  espacioId,
  proyectoId,
  onEspacio,
  onProyecto,
  disabled = false,
  onAccesoPerdido,
}: Props) {
  const espaciosQuery = useEspacios();
  const espacios = espaciosQuery.espacios;
  const [picker, setPicker] = useState<'espacio' | 'proyecto' | null>(null);

  const proyectosQuery = useInfiniteQuery({
    queryKey: ['proyectos', espacioId, 'captura-destino'],
    enabled: espacioId !== null,
    initialPageParam: 1,
    queryFn: ({ pageParam }) => listarProyectos(espacioId!, { page: pageParam, pageSize: 50 }),
    getNextPageParam: (ultima) =>
      ultima.meta.pagina < ultima.meta.totalPaginas ? ultima.meta.pagina + 1 : undefined,
    retry: false,
  });

  const proyectos = proyectosQuery.isError
    ? []
    : proyectosSeleccionables(
        (proyectosQuery.data?.pages ?? []).flatMap((pagina) => pagina.datos).filter(
          (proyecto) => proyecto.espacioId === espacioId,
        ),
      );
  const espacioElegido = espacios.find((espacio) => espacio.id === espacioId) ?? null;
  const proyectoElegido = proyectos.find((proyecto) => proyecto.id === proyectoId) ?? null;
  // El estado anunciado debe coincidir con el real, también mientras carga.
  const espacioBloqueado = disabled || espaciosQuery.isPending;
  const proyectoBloqueado = disabled || espacioId === null || proyectosQuery.isPending || proyectosQuery.isError;

  // Vigencia sincrónica: una lista o un cierre tardío no puede seleccionar un
  // proyecto de otro espacio ni con el formulario bloqueado.
  const actual = useRef({ espacioId, ids: new Set<string>(), bloqueado: disabled });
  useLayoutEffect(() => {
    actual.current = { espacioId, ids: new Set(proyectos.map((proyecto) => proyecto.id)), bloqueado: disabled };
  });

  const accesoProyectosPerdido = proyectosQuery.isError && accesoDenegado(proyectosQuery.error);
  const notificado = useRef(false);
  useLayoutEffect(() => {
    if (!accesoProyectosPerdido) {
      notificado.current = false;
      return;
    }
    if (notificado.current) return;
    notificado.current = true;
    onAccesoPerdido?.();
  }, [accesoProyectosPerdido, onAccesoPerdido]);

  const elegirEspacio = (id: string | undefined) => {
    if (disabled || !id) return;
    setPicker(null);
    onEspacio(id);
    onProyecto(null);
  };

  const elegirProyecto = (id: string | undefined) => {
    if (disabled || !id) return;
    if (actual.current.bloqueado || actual.current.espacioId !== espacioId || !actual.current.ids.has(id)) return;
    setPicker(null);
    onProyecto(id);
  };

  return (
    <View className="mt-5">
      <Text className="text-[15px] font-semibold text-text">Destino</Text>
      <Text className="mt-1 text-[12px] leading-4 text-text opacity-70">
        Elige el espacio y el proyecto. La captura no adivina el destino.
      </Text>

      <Text className="mb-1.5 mt-3 text-[13px] font-semibold text-text">Espacio</Text>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={espacioElegido ? `Espacio: ${espacioElegido.nombre}` : 'Elegir espacio'}
        accessibilityHint="Abre la lista de tus espacios"
        accessibilityState={{ disabled: espacioBloqueado, expanded: picker === 'espacio' }}
        disabled={espacioBloqueado}
        onPress={() => setPicker('espacio')}
        className="min-h-[52px] flex-row items-center gap-3 rounded-xl border border-[#D5DFD8] bg-white px-4 py-3 active:bg-secondary"
      >
        <Ionicons name="people-outline" size={20} color={colors.primary} />
        <Text className="flex-1 text-[16px] text-text" numberOfLines={1}>
          {espacioElegido?.nombre ?? (espaciosQuery.isPending ? 'Cargando espacios…' : 'Elegir espacio')}
        </Text>
        <Ionicons name="chevron-down" size={18} color={colors.text} />
      </Pressable>

      {espaciosQuery.isError ? (
        <View className="mt-2">
          <Text accessibilityLiveRegion="polite" className="text-[13px] leading-5 text-[#8C2F28]">
            No pudimos cargar tus espacios. {mensajeDeError(espaciosQuery.error)}
          </Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Reintentar espacios"
            onPress={() => void espaciosQuery.refetch()}
            className="mt-1 min-h-[44px] justify-center self-start"
          >
            <Text className="text-[14px] font-semibold text-primary">Reintentar espacios</Text>
          </Pressable>
        </View>
      ) : null}

      <Text className="mb-1.5 mt-4 text-[13px] font-semibold text-text">Proyecto</Text>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={proyectoElegido ? `Proyecto: ${proyectoElegido.nombre}` : 'Elegir proyecto'}
        accessibilityHint={espacioId ? 'Abre la lista de proyectos del espacio' : 'Elige primero un espacio'}
        accessibilityState={{ disabled: proyectoBloqueado }}
        disabled={proyectoBloqueado}
        onPress={() => setPicker('proyecto')}
        className={`min-h-[52px] flex-row items-center gap-3 rounded-xl border border-[#D5DFD8] bg-white px-4 py-3 ${
          espacioId === null ? 'opacity-60' : 'active:bg-secondary'
        }`}
      >
        <Ionicons name="folder-open-outline" size={20} color={colors.primary} />
        <Text className="flex-1 text-[16px] text-text" numberOfLines={1}>
          {proyectoElegido?.nombre
            ? proyectoElegido.nombre
            : proyectoId !== null
              ? 'Proyecto seleccionado'
              : espacioId === null
                ? 'Elige primero un espacio'
                : proyectosQuery.isPending
                  ? 'Cargando proyectos…'
                  : proyectosQuery.isError
                    ? 'Proyectos no disponibles'
                    : 'Elegir proyecto'}
        </Text>
        <Ionicons name="chevron-down" size={18} color={colors.text} />
      </Pressable>

      {proyectoElegido?.esBandejaDeEntrada ? (
        <Text className="mt-1 text-[12px] leading-4 text-text opacity-70">
          Es la Bandeja de entrada del espacio: la tarea quedará ahí sin proyecto propio.
        </Text>
      ) : null}

      {proyectosQuery.isError ? (
        <View className="mt-2">
          <Text accessibilityLiveRegion="polite" className="text-[13px] leading-5 text-[#8C2F28]">
            {accesoProyectosPerdido
              ? 'Ese espacio ya no está disponible o no tienes acceso.'
              : `No pudimos cargar los proyectos. ${mensajeDeError(proyectosQuery.error)}`}
          </Text>
          {!accesoProyectosPerdido ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Reintentar proyectos"
              onPress={() => void proyectosQuery.refetch()}
              className="mt-1 min-h-[44px] justify-center self-start"
            >
              <Text className="text-[14px] font-semibold text-primary">Reintentar proyectos</Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}

      {espacioId !== null && proyectosQuery.isSuccess && proyectos.length === 0 && !proyectosQuery.hasNextPage ? (
        <Text className="mt-2 text-[13px] leading-5 text-text">
          Este espacio no tiene proyectos disponibles para crear tareas.
        </Text>
      ) : null}

      {espaciosQuery.hasNextPage ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Cargar más espacios"
          disabled={disabled || espaciosQuery.isFetchingNextPage}
          onPress={() => void espaciosQuery.fetchNextPage()}
          className="mt-2 min-h-[44px] justify-center self-start"
        >
          {espaciosQuery.isFetchingNextPage ? (
            <ActivityIndicator color={colors.primary} />
          ) : (
            <Text className="text-[14px] font-semibold text-primary">Cargar más espacios</Text>
          )}
        </Pressable>
      ) : null}

      {espacioId !== null && proyectosQuery.hasNextPage ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Cargar más proyectos"
          disabled={disabled || proyectosQuery.isFetchingNextPage}
          onPress={() => void proyectosQuery.fetchNextPage()}
          className="mt-2 min-h-[44px] justify-center self-start"
        >
          {proyectosQuery.isFetchingNextPage ? (
            <ActivityIndicator color={colors.primary} />
          ) : (
            <Text className="text-[14px] font-semibold text-primary">Cargar más proyectos</Text>
          )}
        </Pressable>
      ) : null}

      <PickerModal
        visible={picker === 'espacio'}
        titulo="Elige el espacio"
        opciones={espacios.map((espacio) => ({
          valor: espacio.id,
          etiqueta: espacio.nombre,
          detalle: espacio.esPersonal ? 'Espacio personal' : 'Espacio de equipo',
        }))}
        valor={espacioId ?? undefined}
        onSeleccionar={elegirEspacio}
        onCerrar={() => setPicker(null)}
        mostrarLimpiar={false}
      />
      <PickerModal
        visible={picker === 'proyecto'}
        titulo="Elige el proyecto"
        opciones={proyectos.map((proyecto) => ({
          valor: proyecto.id,
          etiqueta: proyecto.nombre,
          detalle: proyecto.esBandejaDeEntrada ? 'Bandeja de entrada' : undefined,
        }))}
        valor={proyectoId ?? undefined}
        onSeleccionar={elegirProyecto}
        onCerrar={() => setPicker(null)}
        mostrarLimpiar={false}
      />
    </View>
  );
}
