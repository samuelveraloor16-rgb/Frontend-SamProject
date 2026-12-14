/**
 * Captura rápida experimental: reglas deterministas en el cliente.
 *
 * No hay IA, servicio externo ni probabilidad. El texto se interpreta con las
 * reglas documentadas en `docs/EXPERIMENTAL_CAPTURA_RAPIDA.md`:
 * - Título: todo lo que no se reconoce como fecha o prioridad.
 * - Fechas: «hoy», «mañana», «pasado mañana», `dd/mm`, `dd/mm/aaaa`,
 *   `dd/mm/aa` y `D de <mes>` con año opcional.
 * - Prioridad: solo la forma explícita «prioridad alta|media|baja». Una
 *   palabra suelta como «alta» nunca se interpreta: es contexto habitual
 *   («presión alta», «velocidad alta») y se conserva en el título.
 *
 * Si una fecha es inválida, ya pasó o el texto es ambiguo, no se inventa una
 * fecha: se conserva el texto en el título y se avisa. El espacio, el proyecto
 * y el responsable nunca se deducen del texto.
 *
 * Sin dependencias de React ni de la red: son funciones puras y probables.
 */
import type { CrearTareaInput } from '../api/tareas';
import { validarTituloTarea } from './accionesProyecto';
import { esFechaCivil, finDiaAIso } from './fechas';
import { moverDias } from './calendario';

/** Prioridades que reconocen las reglas; `URGENTE` no se infiere del texto. */
export type PrioridadCaptura = 'BAJA' | 'MEDIA' | 'ALTA';

export const PRIORIDADES_CAPTURA: readonly PrioridadCaptura[] = ['BAJA', 'MEDIA', 'ALTA'];

export const ETIQUETAS_PRIORIDAD_CAPTURA: Record<PrioridadCaptura, string> = {
  BAJA: 'Baja',
  MEDIA: 'Media',
  ALTA: 'Alta',
};

export type FechaCaptura = {
  /** Día civil `YYYY-MM-DD` en el calendario del usuario. */
  civil: string;
  /** Texto reconocido, tal como lo escribió la persona. */
  original: string;
  tipo: 'HOY' | 'MANANA' | 'PASADO_MANANA' | 'EXPLICITA';
};

export type InterpretacionCaptura = {
  /** Resto depurado; puede requerir corrección si quedó vacío. */
  titulo: string;
  /** `null` = no reconocida; el backend aplicará su valor por defecto. */
  prioridad: PrioridadCaptura | null;
  fecha: FechaCaptura | null;
  /** Explicaciones en español de lo que no se aplicó. Nunca silenciosas. */
  avisos: string[];
};

const PUNTUACION = '.,;:¡!¿?()[]{}"«»\'“”…-–—';
const CONECTORES = new Set(['el', 'para', 'del', 'hasta']);
const NIVELES: Record<string, PrioridadCaptura> = {
  baja: 'BAJA',
  media: 'MEDIA',
  alta: 'ALTA',
};
const MESES: Record<string, number> = {
  enero: 1,
  febrero: 2,
  marzo: 3,
  abril: 4,
  mayo: 5,
  junio: 6,
  julio: 7,
  agosto: 8,
  septiembre: 9,
  setiembre: 9,
  octubre: 10,
  noviembre: 11,
  diciembre: 12,
};

type Token = { texto: string; normal: string };

type CandidatoFecha = {
  desde: number;
  hasta: number;
  texto: string;
  tipo: FechaCaptura['tipo'] | 'NUMERICA' | 'MES';
  dia?: number;
  mes?: number;
  anio?: number;
};

type CandidatoPrioridad = { desde: number; hasta: number; nivel: PrioridadCaptura; texto: string };

/** Minúsculas y sin diacríticos solo para comparar; el título conserva el original. */
function normalizar(valor: string): string {
  return valor.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
}

function tokenizar(texto: string): Token[] {
  const tokens: Token[] = [];
  const patron = /\S+/gu;
  let match: RegExpExecArray | null;
  while ((match = patron.exec(texto)) !== null) {
    const bruto = match[0];
    let desde = 0;
    let hasta = bruto.length;
    while (desde < hasta && PUNTUACION.includes(bruto[desde]!)) desde++;
    while (hasta > desde && PUNTUACION.includes(bruto[hasta - 1]!)) hasta--;
    const core = bruto.slice(desde, hasta);
    if (core === '') continue;
    tokens.push({ texto: core, normal: normalizar(core) });
  }
  return tokens;
}

function anioDesdeTexto(texto: string): number | null {
  if (!/^\d{2}$|^\d{4}$/.test(texto)) return null;
  if (texto.length === 4) return Number(texto);
  return 2000 + Number(texto);
}

function buscarCandidatos(tokens: Token[]): {
  fechas: CandidatoFecha[];
  prioridades: CandidatoPrioridad[];
} {
  const fechas: CandidatoFecha[] = [];
  const prioridades: CandidatoPrioridad[] = [];
  for (let i = 0; i < tokens.length; i++) {
    const actual = tokens[i]!;
    const siguiente = tokens[i + 1];
    const siguiente2 = tokens[i + 2];

    if (actual.normal === 'pasado' && siguiente?.normal === 'manana') {
      fechas.push({ desde: i, hasta: i + 1, texto: `${actual.texto} ${siguiente.texto}`, tipo: 'PASADO_MANANA' });
      i += 1;
      continue;
    }

    if (actual.normal === 'hoy') {
      fechas.push({ desde: i, hasta: i, texto: actual.texto, tipo: 'HOY' });
      continue;
    }

    if (actual.normal === 'manana') {
      const anterior = tokens[i - 1]?.normal;
      // «la mañana», «una mañana», «por la mañana»: uso contextual, no fecha.
      if (anterior === 'la' || anterior === 'una') continue;
      fechas.push({ desde: i, hasta: i, texto: actual.texto, tipo: 'MANANA' });
      continue;
    }

    const numerica = /^(\d{1,2})\/(\d{1,2})(?:\/(\d{2}|\d{4}))?$/.exec(actual.texto);
    if (numerica) {
      const anio = numerica[3] === undefined ? undefined : anioDesdeTexto(numerica[3]);
      fechas.push({
        desde: i,
        hasta: i,
        texto: actual.texto,
        tipo: 'NUMERICA',
        dia: Number(numerica[1]),
        mes: Number(numerica[2]),
        ...(anio === null || anio === undefined ? {} : { anio }),
      });
      continue;
    }

    const mesNombre = siguiente2 ? MESES[siguiente2.normal] : undefined;
    if (/^\d{1,2}$/.test(actual.texto) && siguiente?.normal === 'de' && mesNombre !== undefined) {
      let hasta = i + 2;
      let anio: number | undefined;
      const posibleDe = tokens[i + 3];
      const posibleAnio = tokens[i + 4];
      if (posibleDe?.normal === 'de' && posibleAnio) {
        const valor = anioDesdeTexto(posibleAnio.texto);
        if (valor !== null) {
          anio = valor;
          hasta = i + 4;
        }
      }
      fechas.push({
        desde: i,
        hasta,
        texto: tokens.slice(i, hasta + 1).map((t) => t.texto).join(' '),
        tipo: 'MES',
        dia: Number(actual.texto),
        mes: mesNombre,
        ...(anio === undefined ? {} : { anio }),
      });
      i = hasta;
      continue;
    }

    if (actual.normal === 'prioridad' && siguiente && NIVELES[siguiente.normal]) {
      prioridades.push({
        desde: i,
        hasta: i + 1,
        nivel: NIVELES[siguiente.normal]!,
        texto: `${actual.texto} ${siguiente.texto}`,
      });
      i += 1;
    }
  }
  return { fechas, prioridades };
}

function resolverCivil(candidato: CandidatoFecha, hoy: string): { civil: string } | { error: string } {
  if (candidato.tipo === 'HOY') return { civil: hoy };
  if (candidato.tipo === 'MANANA') return { civil: moverDias(hoy, 1) };
  if (candidato.tipo === 'PASADO_MANANA') return { civil: moverDias(hoy, 2) };

  const dia = candidato.dia;
  const mes = candidato.mes;
  if (dia === undefined || mes === undefined || dia < 1 || dia > 31 || mes < 1 || mes > 12) {
    return { error: `«${candidato.texto}» no es una fecha válida; se conserva en el título.` };
  }
  const anio = candidato.anio ?? Number(hoy.slice(0, 4));
  const civil = `${String(anio).padStart(4, '0')}-${String(mes).padStart(2, '0')}-${String(dia).padStart(2, '0')}`;
  if (!esFechaCivil(civil)) {
    return { error: `«${candidato.texto}» no es una fecha válida; se conserva en el título.` };
  }
  if (civil < hoy) {
    return {
      error: `«${candidato.texto}» ya pasó en tu calendario; no se aplicó como fecha. Elige otra fecha en la vista previa.`,
    };
  }
  return { civil };
}

function limpiarTitulo(texto: string): string {
  return texto
    .replace(/\s+/gu, ' ')
    .replace(/^[,;:.¡!¿?\-–—\s]+/u, '')
    .replace(/[,;:\-–—\s]+$/u, '')
    .trim();
}

/**
 * Interpreta el texto con el día civil de hoy en el calendario del usuario.
 * El horizonte sin año es el año civil actual: una fecha ya pasada no se
 * traslada al año siguiente; se conserva el texto y se avisa.
 */
export function interpretarCaptura(texto: string, hoyCivil: string): InterpretacionCaptura {
  const original = texto.trim();
  if (!esFechaCivil(hoyCivil)) {
    return {
      titulo: original,
      prioridad: null,
      fecha: null,
      avisos: ['No pudimos determinar el día de hoy; escribe el título y elige la fecha manualmente.'],
    };
  }
  if (original === '') return { titulo: '', prioridad: null, fecha: null, avisos: [] };

  const tokens = tokenizar(original);
  const { fechas, prioridades } = buscarCandidatos(tokens);
  const consumidos = new Set<number>();
  const avisos: string[] = [];

  const validas: { candidato: CandidatoFecha; civil: string }[] = [];
  for (const candidato of fechas) {
    const resuelto = resolverCivil(candidato, hoyCivil);
    if ('error' in resuelto) avisos.push(resuelto.error);
    else validas.push({ candidato, civil: resuelto.civil });
  }

  const civiles = [...new Set(validas.map((v) => v.civil))];
  let fecha: FechaCaptura | null = null;
  if (civiles.length > 1) {
    const textos = validas.map((v) => `«${v.candidato.texto}»`).join(' y ');
    avisos.push(`El texto indica fechas distintas (${textos}); no se aplicó ninguna. Corrige la fecha en la vista previa.`);
  } else if (civiles.length === 1) {
    const civil = civiles[0]!;
    const aplicadas = validas.filter((v) => v.civil === civil);
    const primera = aplicadas[0]!.candidato;
    fecha = {
      civil,
      original: primera.texto,
      tipo: primera.tipo === 'NUMERICA' || primera.tipo === 'MES' ? 'EXPLICITA' : primera.tipo,
    };
    for (const aplicada of aplicadas) {
      for (let i = aplicada.candidato.desde; i <= aplicada.candidato.hasta; i++) consumidos.add(i);
      for (let i = aplicada.candidato.desde - 1; i >= 0 && CONECTORES.has(tokens[i]!.normal); i--) consumidos.add(i);
    }
  }

  const niveles = [...new Set(prioridades.map((p) => p.nivel))];
  let prioridad: PrioridadCaptura | null = null;
  if (niveles.length > 1) {
    avisos.push('El texto indica más de una prioridad; no se aplicó ninguna. Elige una prioridad en la vista previa.');
  } else if (niveles.length === 1) {
    prioridad = niveles[0]!;
    for (const candidato of prioridades) {
      if (candidato.nivel !== prioridad) continue;
      for (let i = candidato.desde; i <= candidato.hasta; i++) consumidos.add(i);
    }
  }

  const resto = limpiarTitulo(tokens.filter((_, indice) => !consumidos.has(indice)).map((t) => t.texto).join(' '));
  const tituloFinal = resto === '' ? original : resto;
  if (resto === '') {
    avisos.push('El texto solo indicaba fecha o prioridad; escribe el título de la tarea antes de guardar.');
    fecha = null;
  }

  return { titulo: tituloFinal, prioridad, fecha, avisos };
}

/** Borrador editable de la vista previa (nada se envía sin confirmación). */
export type BorradorCaptura = {
  titulo: string;
  /** `''` = sin fecha. */
  fechaCivil: string;
  prioridad: PrioridadCaptura;
};

export type ResultadoPayloadCaptura = {
  input: CrearTareaInput | null;
  errorTitulo: string | null;
  errorFecha: string | null;
};

/**
 * Cuerpo exacto del POST existente `/proyectos/:proyectoId/tareas`.
 * `MEDIA` se omite porque es el valor por defecto del backend, igual que en
 * el alta ordinaria. La fecha viaja como el último instante del día civil en
 * la zona IANA resuelta, nunca como un offset fijo ni como inicio de día.
 */
export function construirPayloadCaptura(borrador: BorradorCaptura, zona: string): ResultadoPayloadCaptura {
  const errorTitulo = validarTituloTarea(borrador.titulo);
  let errorFecha: string | null = null;
  let fechaIso: string | null = null;

  const civil = borrador.fechaCivil.trim();
  if (civil !== '') {
    if (!esFechaCivil(civil)) {
      errorFecha = 'La fecha elegida no es válida. Elige otra o quítala.';
    } else {
      fechaIso = finDiaAIso(civil, zona);
      if (!fechaIso) {
        errorFecha = `No pudimos determinar el final del día en la zona «${zona}». Elige otra fecha o revisa la zona del dispositivo.`;
      }
    }
  }

  if (errorTitulo || errorFecha) return { input: null, errorTitulo, errorFecha };

  const input: CrearTareaInput = { titulo: borrador.titulo.trim() };
  if (borrador.prioridad !== 'MEDIA') input.prioridad = borrador.prioridad;
  if (fechaIso) input.fechaLimite = fechaIso;
  return { input, errorTitulo: null, errorFecha: null };
}

/** El envío exige zona real, destino elegido y una vista previa válida. */
export function puedeEnviarCaptura(estado: {
  zona: string | null;
  espacioId: string | null;
  proyectoId: string | null;
  proyectoDisponible: boolean;
  errorTitulo: string | null;
  errorFecha: string | null;
  enviando: boolean;
  resultadoIncierto: boolean;
}): boolean {
  return (
    estado.zona !== null &&
    estado.espacioId !== null &&
    estado.proyectoId !== null &&
    estado.proyectoDisponible &&
    estado.errorTitulo === null &&
    estado.errorFecha === null &&
    !estado.enviando &&
    !estado.resultadoIncierto
  );
}

/** Proyectos admitidos como destino: los visibles y no archivados. */
export function proyectosSeleccionables<T extends { archivado: boolean }>(proyectos: readonly T[]): T[] {
  return proyectos.filter((proyecto) => proyecto.archivado !== true);
}

