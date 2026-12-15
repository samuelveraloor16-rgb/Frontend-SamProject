import type { NavigatorScreenParams } from '@react-navigation/native';
import type { VistaAsistenteUniversal } from '../api/asistenteUniversal.types';

export type PrincipalTabParamList = {
  Inicio: undefined;
  Bandeja: undefined;
  MiDia: undefined;
};

export type RootStackParamList = {
  Chat: { vista: VistaAsistenteUniversal };
  /** Público: acceso y registro. */
  Acceso: undefined;
  Registro: undefined;
  Recuperar: undefined;
  Perfil: undefined;
  Notificaciones: undefined;
  Invitaciones: undefined;
  CambiarContrasena: undefined;
  /** Autenticado: pestañas principales (Inicio, Bandeja). */
  Principal: NavigatorScreenParams<PrincipalTabParamList> | undefined;
  /** Espacio de trabajo: proyectos, miembros e invitaciones. */
  Espacio: { espacioId: string };
  MiembrosEspacio: { espacioId: string };
  /** Detalle de proyecto: progreso RF-11 + tareas en lista. */
  Proyecto: { proyectoId: string };
  /** Panel RF22: consulta dedicada, solo lectura. */
  PanelProyecto: { proyectoId: string };
  /** Historial de actividad Fase 3: lectura paginada, sin mutaciones. */
  Historial: { tipo: 'proyecto' | 'tarea'; id: string };
  /**
   * Lista de tareas con filtros (RF-16).
   * - `proyectoId`: tareas de un proyecto.
   * - `bandeja` + `espacioId`: Bandeja de entrada de ese espacio.
   */
  Tareas: { proyectoId?: string; espacioId?: string; bandeja?: boolean } | undefined;
  /** Detalle de tarea: ver y editar (RF-12). */
  TareaDetalle: { tareaId: string };
  /**
   * Alta contextual de tarea dentro de un proyecto (RF-09/RF-12).
   * `proyectoId` es obligatorio: nunca se crea en la Bandeja desde aquí.
   */
  CrearTarea: { proyectoId: string };
  /** Tablero Kanban (RF-17). Mismos modos que Tareas. */
  Kanban: { proyectoId?: string; espacioId?: string; bandeja?: boolean } | undefined;
  /** Calendario del espacio (RF-18): vista mensual/semanal + tareas del día. */
  Calendario: { espacioId: string };
  /** Tarea rápida → Bandeja (RF-13). Sin espacioId: Bandeja del espacio personal. */
  TareaRapida: { espacioId?: string; origen?: 'bandeja' } | undefined;
  /**
   * Captura rápida experimental: texto natural → vista previa editable →
   * POST existente en el proyecto elegido. No sustituye la tarea rápida RF-13.
   */
  CapturaRapida: undefined;
  /** Aceptación de invitación por token (RF-06). Enlace: samproject://invitar?token=... */
  AceptarInvitacion: { token?: string } | undefined;
};
