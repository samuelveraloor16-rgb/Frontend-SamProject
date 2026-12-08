/**
 * Reglas de presentación para crear/eliminar tareas y proyectos (Fase 1:
 * RF-09, RF-12, RF-13, RF-16, RF-17).
 *
 * Sin dependencias de React ni de la red: son funciones puras para que las
 * pruebas focales puedan afirmar comportamiento. No calculan métricas ni
 * deciden permisos por su cuenta: reflejan el contrato y el rol que informa
 * el backend.
 */
import type { CrearTareaInput } from '../api/tareas';
import type { PrioridadTarea, RolEspacio } from '../api/types';
import { entradaAIso } from './fechaEntrada';

/** El backend valida el máximo; aquí solo se evita enviar algo inválido. */
export const TITULO_TAREA_MAX = 200;

/** Título obligatorio, 1–200 caracteres sin contar espacios externos. */
export function validarTituloTarea(titulo: string): string | null {
  const limpio = titulo.trim();
  if (limpio.length === 0) return 'El título es obligatorio.';
  if (limpio.length > TITULO_TAREA_MAX) {
    return `El título no puede superar los ${TITULO_TAREA_MAX} caracteres.`;
  }
  return null;
}

export type BorradorTarea = {
  titulo: string;
  descripcion?: string;
  /** `MEDIA` es el valor por defecto del backend: si se queda así, no viaja. */
  prioridad?: PrioridadTarea;
  responsableId?: string | null;
  /** Texto del campo «AAAA-MM-DD»; vacío = sin fecha. */
  fechaLimite?: string;
  etiquetaIds?: string[];
};

export type ResultadoBorradorTarea = {
  /** `null` si el borrador no puede enviarse todavía. */
  input: CrearTareaInput | null;
  errorTitulo: string | null;
  fechaInvalida: boolean;
};

/**
 * Construye el cuerpo del POST /proyectos/:id/tareas.
 * - Solo título obligatorio; el resto se omite si está vacío.
 * - `PENDIENTE`/`MEDIA` los aplica el backend: la app no envía estado.
 * - La fecha se convierte con la misma validación del detalle (rechaza
 *   fechas imposibles como 2026-02-30).
 */
export function construirCrearTareaInput(borrador: BorradorTarea): ResultadoBorradorTarea {
  const errorTitulo = validarTituloTarea(borrador.titulo);
  const fechaTexto = (borrador.fechaLimite ?? '').trim();
  const fechaIso = fechaTexto === '' ? null : entradaAIso(fechaTexto);
  const fechaInvalida = fechaTexto !== '' && fechaIso === null;

  if (errorTitulo || fechaInvalida) {
    return { input: null, errorTitulo, fechaInvalida };
  }

  const input: CrearTareaInput = { titulo: borrador.titulo.trim() };
  const descripcion = (borrador.descripcion ?? '').trim();
  if (descripcion !== '') input.descripcion = descripcion;
  if (borrador.prioridad && borrador.prioridad !== 'MEDIA') input.prioridad = borrador.prioridad;
  if (borrador.responsableId) input.responsableId = borrador.responsableId;
  if (fechaIso) input.fechaLimite = fechaIso;

  const etiquetas = (borrador.etiquetaIds ?? []).filter(
    (id) => typeof id === 'string' && id.trim() !== '',
  );
  if (etiquetas.length > 0) input.etiquetas = etiquetas;

  return { input, errorTitulo: null, fechaInvalida: false };
}

/**
 * Solo un ADMINISTRADOR confirmado del espacio del proyecto y nunca la
 * Bandeja de entrada pueden eliminar. Rol desconocido o MIEMBRO: sin acción.
 * La autorización real la vuelve a decidir el backend (403).
 */
export function puedeEliminarProyecto(proyecto: {
  miRol?: RolEspacio | null;
  esBandejaDeEntrada?: boolean | null;
} | null): boolean {
  if (!proyecto) return false;
  return proyecto.miRol === 'ADMINISTRADOR' && proyecto.esBandejaDeEntrada !== true;
}

/** Texto exacto del Alert de borrado: permanente y en cascada. */
export function mensajeEliminacionProyecto(nombre: string): string {
  return `Se eliminará permanentemente «${nombre}», junto con sus tareas, subtareas, comentarios y adjuntos asociados. Esta acción no se puede deshacer.`;
}

export const MENSAJE_ESCRITURA_INCIERTA =
  'No pudimos confirmar el resultado. Actualiza la lista antes de intentarlo de nuevo.';

/**
 * Una escritura sin respuesta confirmada (red, timeout, 5xx) no debe repetirse
 * ni presentarse como éxito. Cualquier error no tipado también es incierto.
 */
export function resultadoIncierto(error: unknown): boolean {
  const statusCode = (error as { statusCode?: unknown } | null)?.statusCode;
  return (
    typeof statusCode !== 'number' ||
    statusCode === 0 ||
    statusCode === 408 ||
    statusCode >= 500
  );
}

/**
 * Mensaje para una acción fallida. 401 lo gestiona el flujo global de sesión;
 * 403 y 404 informan sin prometer éxito; el resto conserva el mensaje del
 * backend (validación 400) o el aviso de resultado incierto.
 */
export function mensajeErrorEscritura(error: unknown, mensajeBase = ''): string {
  const statusCode = (error as { statusCode?: unknown } | null)?.statusCode;
  if (statusCode === 401) {
    return 'Tu sesión ya no está activa. Vuelve a iniciar sesión para continuar.';
  }
  if (statusCode === 403) return 'No tienes permiso para realizar esta acción.';
  if (statusCode === 404) {
    return 'Este proyecto o tarea ya no está disponible o no tienes acceso.';
  }
  if (resultadoIncierto(error)) return MENSAJE_ESCRITURA_INCIERTA;
  return mensajeBase || 'No pudimos completar la acción. Inténtalo de nuevo.';
}

/**
 * Claves TanStack que dependen de una tarea creada en un proyecto concreto
 * (lista, Kanban, calendario, progreso y contadores). El panel RF-22 no usa
 * caché de TanStack: sus cifras siempre vienen del backend.
 */
export function clavesInvalidacionTrasCrearTarea(proyectoId: string): unknown[][] {
  return [
    ['tareas'],
    ['proyecto', proyectoId],
    ['progreso', proyectoId],
    ['proyectos'],
    ['proyecto-bandeja'],
    ['bandeja-total'],
    ['calendario'],
  ];
}

/** Igual que la creación contextual, sin proyecto conocido (Bandeja). */
export function clavesInvalidacionTrasCrearTareaRapida(): unknown[][] {
  return [
    ['tareas'],
    ['proyecto-bandeja'],
    ['progreso'],
    ['proyectos'],
    ['bandeja-total'],
    ['calendario'],
  ];
}

/** Edición: metadatos capturados al enviar; ningún filtro o dato de UI se altera. */
export function clavesInvalidacionTrasEditarTarea(origen: {
  tareaId: string;
  proyectoId: string;
  espacioId?: string;
}): unknown[][] {
  return [
    ['tarea', origen.tareaId],
    ['tareas'], // Listas y Kanban, con todos sus filtros/páginas.
    ['proyecto', origen.proyectoId],
    ['progreso', origen.proyectoId],
    ['proyectos'],
    ['proyecto-bandeja', origen.proyectoId],
    origen.espacioId ? ['bandeja-total', origen.espacioId] : ['bandeja-total'],
    origen.espacioId ? ['calendario', origen.espacioId] : ['calendario'],
  ];
}

/** Mensaje genérico y persistente cuando el backend deniega o niega el recurso. */
export const MENSAJE_ACCESO_PROYECTO =
  'Este proyecto ya no está disponible o no tienes acceso.';

/** 403/404 = acceso perdido conocido; una caída de red no revoca permisos. */
export function accesoDenegado(error: unknown): boolean {
  const statusCode = (error as { statusCode?: unknown } | null)?.statusCode;
  return statusCode === 403 || statusCode === 404;
}

export type GuardaContexto = {
  /** Capturar al enviar, no al resolver: salir y volver no revive la intención. */
  capturar: () => () => boolean;
  /** La pantalla sigue montada, enfocada y con la misma clave de contexto. */
  vigente: (claveOperacion: string) => boolean;
  montada: () => boolean;
  alMontar: () => void;
  alDesmontar: () => void;
  alEnfocar: () => void;
  alDesenfocar: () => void;
  cambiarContexto: (clave: string) => void;
};

/**
 * Evita que un callback tardío (crear/guardar/eliminar) navegue o cambie
 * estado de una pantalla que ya no está vigente o de otro proyecto/espacio.
 * La invalidación de caché se hace igualmente: el backend ya ejecutó la
 * escritura y no se promete cancelarla.
 */
export function crearGuardaContexto(claveInicial: string): GuardaContexto {
  let montada = false;
  let enfocada = false;
  let clave = claveInicial;
  let generacion = 0;
  return {
    capturar() {
      const origen = clave;
      const turno = generacion;
      return () => montada && enfocada && clave === origen && generacion === turno;
    },
    vigente(claveOperacion) {
      return montada && enfocada && clave === claveOperacion;
    },
    montada() {
      return montada;
    },
    alMontar() {
      montada = true;
    },
    alDesmontar() {
      generacion++;
      montada = false;
      enfocada = false;
    },
    alEnfocar() {
      enfocada = true;
    },
    alDesenfocar() {
      generacion++;
      enfocada = false;
    },
    cambiarContexto(nueva) {
      if (clave !== nueva) generacion++;
      clave = nueva;
    },
  };
}

/**
 * Tras un 204 de DELETE /proyectos/:id: se retiran las cachés del proyecto
 * eliminado (para no navegar a datos obsoletos ni reintentar 404) y se
 * invalidan las colecciones que cambian de tamaño.
 */
export function planCacheEliminarProyecto(proyectoId: string): {
  eliminar: unknown[][];
  invalidar: unknown[][];
} {
  return {
    eliminar: [
      ['proyecto', proyectoId],
      ['progreso', proyectoId],
      ['tareas', `proyecto:${proyectoId}`],
    ],
    invalidar: [
      ['tareas'],
      ['progreso'],
      ['proyectos'],
      ['proyecto-bandeja'],
      ['bandeja-total'],
      ['calendario'],
    ],
  };
}

export type GuardaApertura = {
  iniciarArrastre: (tareaId: string) => void;
  finalizarArrastre: () => void;
  puedeAbrir: (tareaId: string) => boolean;
};

/**
 * Kanban: mantener pulsado inicia el arrastre y no debe abrir el detalle al
 * soltar. La guarda se activa al iniciar el pan y se libera al terminar; un
 * toque corto nunca la activa.
 */
export function crearGuardaApertura(): GuardaApertura {
  let arrastrando = false;
  return {
    iniciarArrastre() {
      arrastrando = true;
    },
    finalizarArrastre() {
      arrastrando = false;
    },
    puedeAbrir() {
      return !arrastrando;
    },
  };
}

export type GuardaEnvio = {
  /** Ejecuta una sola vez; devuelve false si ya había un envío en curso. */
  intentar: (ejecutar: () => void) => boolean;
  /** Permite un nuevo intento manual tras un error confirmado. */
  liberar: () => void;
};

/**
 * Bloqueo sincrónico de doble envío: el estado `isPending` de la mutación
 * llega tarde para dos toques en el mismo fotograma (botón + teclado).
 */
export function crearGuardaEnvio(): GuardaEnvio {
  let enCurso = false;
  return {
    intentar(ejecutar) {
      if (enCurso) return false;
      enCurso = true;
      ejecutar();
      return true;
    },
    liberar() {
      enCurso = false;
    },
  };
}
