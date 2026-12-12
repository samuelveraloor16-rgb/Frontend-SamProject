# RF12: atributos visibles — cotejo acotado

## Alcance y evidencia

DERCAS RF12 exige tareas/subtareas con responsable, prioridad, etiquetas y fecha
límite, presentes en las vistas del proyecto. Contrato API §4 vigente:
`GET /proyectos/:proyectoId/tareas` devuelve `etiquetas:[{id,nombre,color}]`;
`GET /tareas/:id` incluye prioridad y `vencida` en `subtareasDetalle`, pero no
etiquetas en ese resumen. No se amplía el contrato ni se requieren consultas nuevas.

Dos omisiones verificadas y resueltas:

- `components/TareaItem.tsx` ignoraba las etiquetas del listado. Ahora presenta
  sus nombres completos en filas de raíz e hija (incluidas hijas cuyo padre no
  está cargado), sin UUID ni peticiones por fila. `lib/jerarquiaTareas.ts` conserva
  el campo opcional: su ausencia en un resumen no se interpreta como lista vacía
  acreditada. No añade etiquetas inventadas.
- `screens/TareaDetalleScreen.tsx` mostraba título, responsable y fecha de cada
  subtarea, pero omitía su prioridad y expresaba vencimiento solo por color.
  Ahora reutiliza `PrioridadBadge` y el texto «Vencida» según el booleano servidor.
  Conserva apertura del detalle y lectura en archivados; sin nuevas escrituras.

Presentación sobria dentro del diseño aprobado: tipografía existente, nombres
sin recorte, envoltura de etiquetas, paleta institucional secundaria/texto y
estilo de vencida existente. Skill frontend-design y referencia Expo SDK58
consultadas. Sin rediseño, dependencias ni configuración nativa nueva.

## RF16 y RF22 conservados, no rehechos

- `components/TareasContent.tsx`: estado, prioridad, responsable, texto y
  vencidas se envían a la API por listado paginado; directorio de responsables
  del espacio ya paginado. No se encontró aquí otra brecha estable que exija
  cambiar filtros. No implica cotejo exhaustivo de todas las combinaciones.
- `screens/PanelProyectoScreen.tsx`, `api/metricas.ts` y
  `lib/PanelProyectoController.ts`: pendientes/enCurso/hechas/trabajoPendiente/
  vencidas/total/progreso proceden de `GET /proyectos/:id/metricas`; solo las
  anchuras de barras son geometría. Fallo retira cifras previas, sin ceros falsos.
  No se implementa ritmo ni estimación sin fuente. RF22 continúa parcial global:
  igualdad con asistente no acreditada; RF29–RF34 retirados, no reactivados.

## Validación técnica

- 108/108 pruebas focales pasan: `rf12-rf13-rf09-movil`, `jerarquia-tareas`,
  `rf12-subtarea-form` y `rf22-panel`. Dos regresiones nuevas verifican etiquetas
  de raíz/hija, apertura sin escritura, ausencia legítima del campo, prioridad y
  booleano de vencida incluso sin fecha. Cliente API TypeScript real y
  organización real con **fetch simulado**; hooks/hosts RN simulados.
- `npm run typecheck`, `npx eslint src`, `git diff --check`: PASS.
- No nueva suite global, Nest/PostgreSQL, fixtures en BD ni E2E Android/iOS.
  No se afirma validación física, lector de pantalla ni layout en dispositivo.
- Metro existente: manifest SDK58, bundle y mapa responden200; los tres módulos
  modificados coinciden con el código fuente servido. IP del manifest coincide
  con la interfaz local y QR existente (checksum conservado), sin escaneo físico.
  API LAN sin sesión responde401. Servicios existentes preservados sin reinicio.

## Pendientes originales conservados

RF12 no queda aprobado globalmente: Kanban mantiene solo raíces, iniciales de
responsable y apertura de subtareas mediante detalle; no expone etiquetas en sus
tarjetas. Calendario no se modifica. RF16 conserva implementación existente;
RF22 requiere coherencia real con el asistente cuando se autorice su validación.
QA física general y RF07 siguen abiertos. Sin cambios en IA, auth/perfil/roles,
servicios, CHECK v3, grants globales, adjuntos ni canales externos.
