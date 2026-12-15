/** Contrato universal-v1 publicado en Backend c36983b; la API aún no está desplegada. */
export type VistaAsistenteUniversal =
  | { tipo: 'INICIO' | 'MI_DIA' }
  | { tipo: 'ESPACIO' | 'PROYECTO' | 'TAREA'; id: string };

/** SELECCION es exclusivamente un alcance devuelto por el servidor. */
export type AlcanceAsistenteUniversal = VistaAsistenteUniversal
  | { tipo: 'SELECCION'; proyectoIds: string[] };

export type ConsultaAsistenteUniversal = {
  pregunta: string;
  vista: VistaAsistenteUniversal;
} & (
  | { conversacionId?: never; turnoAnterior?: never }
  | { conversacionId: string; turnoAnterior: number }
);

export interface ContextoEfectivoAsistente {
  alcance: AlcanceAsistenteUniversal;
  proyectos: { proyectoId: string; espacioId: string; nombre?: string; espacioNombre?: string }[];
  completo: boolean;
  limiteProyectos: 20;
  instantaneasIndependientes: true;
  zonaHoraria: string;
}

export interface ResultadoAsistenteUniversal {
  respuesta: string;
  conversacionId: string | null;
  turno: number;
  contextoEfectivo: ContextoEfectivoAsistente;
  consultaCobrada: boolean;
}

export interface ConsultaUniversalEnCurso {
  estado: 'EN_CURSO';
  reintentarConMismaClave: true;
}

export interface ConsumoAsistenteUniversal {
  limite: 10;
  consumidas: number;
  saldo: number;
  zona: string;
  inicio: string;
  refillEn: string;
  retryAfterSegundos: number;
}

export interface HistorialAsistenteUniversal {
  conversacionId: string;
  mensajes: { pregunta: string; resultado: ResultadoAsistenteUniversal }[];
  meta: { tamanoPagina: 20; siguienteAntesDeTurno: number | null };
}
