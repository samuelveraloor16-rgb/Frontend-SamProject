import type { SubtareaResumen, Tarea, TareaDetalle } from '../api/types';

// El resumen embebido no incluye etiquetas; la fila completa del listado sí.
export type FilaTarea = SubtareaResumen & { subtareas?: number; etiquetas?: Tarea['etiquetas'] };
export type GrupoTarea = { padre: Tarea; hijos: FilaTarea[] };

/** Solo organiza los registros cargados. Nunca convierte una hija en raíz.
 * Con filtros, solo las hijas devueltas por el listado son coincidencias;
 * un detalle embebido no acredita que sus hijos cumplan los filtros.
 */
export function organizarTareas(tareas: readonly Tarea[], filtradas = false) {
  const unicas = [...new Map(tareas.map((t) => [t.id, t])).values()];
  const porId = new Map(unicas.map((t) => [t.id, t]));
  const principales = unicas.filter((t) => t.tareaPadreId === null);
  const grupos: GrupoTarea[] = principales.map((padre) => {
    const hijos = new Map<string, FilaTarea>();
    if (!filtradas) {
      for (const hijo of (padre as Partial<TareaDetalle>).subtareasDetalle ?? []) {
        const independiente = porId.get(hijo.id);
        if (hijo.id !== padre.id && (!independiente || (independiente.tareaPadreId === padre.id && independiente.proyectoId === padre.proyectoId))) hijos.set(hijo.id, hijo);
      }
    }
    for (const hija of unicas) {
      if (hija.tareaPadreId === padre.id && hija.proyectoId === padre.proyectoId) hijos.set(hija.id, hija);
    }
    return { padre, hijos: [...hijos.values()] };
  });
  const idsPadres = new Set(principales.map((t) => t.id));
  const sinPadreVisible = unicas.filter((t) => t.tareaPadreId !== null && !idsPadres.has(t.tareaPadreId));
  return { grupos, sinPadreVisible };
}
