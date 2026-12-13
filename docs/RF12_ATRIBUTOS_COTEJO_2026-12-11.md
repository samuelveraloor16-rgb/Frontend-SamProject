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

## Continuación del mismo bloque RF12: etiquetas en Kanban

`screens/KanbanScreen.tsx` recibía etiquetas de la misma API de listado y no
las presentaba. Ahora `ContenidoTarjeta` muestra sus nombres unidos por comas,
en una línea secundaria institucional, truncable al final. La etiqueta accesible
del botón incluye los nombres completos; abrir el detalle permite leerlos sin
truncado. Tarjeta normal y flotante usan el mismo contenido. Sin etiquetas no
se reserva fila ni se inventan datos. No se reutiliza el grupo multilínea de
la lista porque rompería la altura fija del área de arrastre.

Se conservan tarjeta/placeholder/flotante de108px, ancho, título de dos líneas,
prioridad, fecha, iniciales y todos los callbacks/umbrales/guardas de gestos.
Sin controles táctiles nuevos, consultas adicionales ni enriquecimiento de API.
La fila compacta usa parte del espacio flexible del título, no una altura nueva.
No se modifican semántica RF17 ni fórmulas de negocio.

88/88 focales pasan (`rf12-kanban-etiquetas`, `jerarquia-tareas`,
`rf12-rf13-rf09-movil`), más typecheck/ESLint src/diff-check PASS. Tres pruebas
nuevas invocan las funciones reales con JSX y Gesture simulados: nombres,
ausencia, accesibilidad completa, prioridad/fecha conservadas, dimensiones
declaradas, click, callbacks inicio/movimiento/fin/finalización cancelada y
deshabilitación del arrastre. La regresión existente prueba la guarda de
apertura durante arrastre. No es ejecución nativa del gesto ni medición visual:
layout con fuentes ampliadas, lectura de pantalla y QA física siguen pendientes.

## Pendientes originales conservados

RF12 no queda aprobado globalmente: Kanban mantiene solo raíces, iniciales de
responsable y apertura de subtareas mediante detalle; sus etiquetas ahora sí
se presentan con los límites de truncado descritos. Calendario no se modifica.
RF16 conserva implementación existente;
RF22 requiere coherencia real con el asistente cuando se autorice su validación.
QA física general y RF07 siguen abiertos. Sin cambios en IA, auth/perfil/roles,
servicios, CHECK v3, grants globales, adjuntos ni canales externos.

## Cotejo posterior acotado

DERCAS RF12 pide crear tareas y subtareas con responsable, prioridad, etiquetas y
fecha límite, y que aparezcan en todas las vistas del proyecto. Formularios,
lista y Kanban ya tratados arriba; calendario tiene fila propia con prioridad,
etiquetas y responsable. Kanban muestra raíces y accede a hijas por detalle;
no se ha acreditado presencia directa de cada subtarea en todas las vistas.
Este cotejo no permite identificar una corrección pequeña y segura adicional sin
alterar el comportamiento o los gestos, por lo que no se modificó RF12. Quedan
pendientes la comprobación completa por vista, datos y QA física; no se declara
aceptación global ni se repiten las correcciones de etiquetas ya publicadas.
