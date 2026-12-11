# RF10 — ficha y miembros del proyecto

11 diciembre 2026. Continuación desde b46246f. **Completo técnico cliente;
no aprobación física ni cierre global.** Toda QA Android/iOS se acumula para
QA general posterior. RF07 y pendientes anteriores permanecen abiertos.
Sin auditoría extensa ni repetición de historial/RF23.

## Implementación

- `src/components/FichaProyecto.tsx`: nombre, descripción, inicio/fin opcionales
  y nombres de miembros recibidos del proyecto. Fechas con utilidad local
  existente, sin desplazar instantes. Sin UUID ni correos en la ficha.
  También visible en archivados, solo lectura. Sustituye descripción duplicada.
- `src/components/SelectorMiembrosProyecto.tsx`: componente compartido por
  creación y edición, consulta directorio del espacio en lectura con páginas20,
  botón cargar más, deduplicación, carga/error/reintento. Conserva selección de
  otras páginas y miembros existentes sin sustituirlos por IDs. Nombres/correos
  del directorio autorizado permiten identificar candidatos; no muestra roles.
  Un error de consulta oculta candidatos y selección cacheados. Clave por espacio
  y generación de sesión, señal de cancelación, guardas de contexto y callbacks.
- `src/screens/EspacioScreen.tsx`: modal de creación con fechas opcionales,
  validación y miembros; el servidor incorpora al creador. Formulario desplazable
  para teclado/pantalla pequeña, sin rediseño ni nuevas dependencias. Al cerrar
  se desmonta/limpia. Bloqueo sincrónico de doble envío, sesión vigente y resultado
  incierto; éxito tardío invalida listado pero no navega ni limpia otro contexto.
- `src/components/GestionProyecto.tsx`: añade miembros al formulario existente;
  no introduce gate de administrador. Si no se tocan, omite el campo. Al cambiar,
  envía el conjunto completo, incluido `[]` para vaciar. Quitar pide confirmación
  explícita **del proyecto al guardar**, nunca del espacio, sus roles ni tareas.
  Confirmación antigua no sobrescribe otra selección ni sobrevive al desmontaje,
  cambio de sesión/contexto o envío pendiente. Cancelar edición descarta borrador.
  Archivados mantienen la restricción existente: desarchivar antes de editar.
- Caché: conserva invalidaciones de proyecto/listados/tareas/progreso/calendario
  de RF09 y añade invalidación del listado incluso ante creación confirmada tarde.
  No modifica lógica RF09 eliminar/archivar, RF12 responsables del **espacio**,
  RF13 traslado, filtros o cálculos de métricas.

## API existente y fuentes exactas

Contrato raíz §2/3 y fuentes backend leídas sin edición:
`src/aplicacion/dtos/proyecto-dtos.ts`,
`src/aplicacion/proyectos/proyectos.service.ts`,
`src/infraestructura/repositorios/prisma-proyecto.repository.ts`.

| Acción | API reutilizada |
|---|---|
| Candidatos | `GET /api/v1/espacios/:id/miembros?page=N&pageSize=20` mediante `listarMiembrosEspacio`, señal AbortSignal |
| Crear | `POST /api/v1/espacios/:id/proyectos`, campos existentes nombre/descripcion/fechaInicio/fechaFin/`miembros?: string[]` |
| Ficha | `GET /api/v1/proyectos/:id`, miembros completos `{id,nombre,email}` |
| Editar | `PATCH /api/v1/proyectos/:id`, `miembros?: string[]`: omitir conserva, array reemplaza, `[]` vacía |

**Nombre público exacto: `miembros`, no `miembrosIds`.** Este último es un
nombre interno del repositorio backend, no un campo REST. Solo se amplían los
tipos cliente existentes con el campo opcional real; no endpoints nuevos.
Crear/editar corresponde a miembro del espacio aunque no integre el proyecto;
quitarse del proyecto no equivale a perder acceso al espacio. Autoridad y
validación definitiva siempre servidor. No se inventan restricciones de creador,
último miembro, administrador o tareas asignadas. GET denegado del proyecto
conserva pantalla de acceso perdido existente, sin ficha/PII cacheada.

Backend paralelo acredita API sin cambio funcional en su informe
`Backend-SamProject/docs/RF10_MIEMBROS_PROYECTO_QA_2026-12-11.md`, commit9595f8a:
7 escenarios/41 peticiones Nest/JWT/Prisma/PostgreSQL aislado, lectura archivados,
permisos, miembros ajenos rechazados, omitir/reemplazar/vaciar y roles invariantes.
Es evidencia **del agente backend**, no ejecución de formularios RN ni integración
de este código cliente con PostgreSQL. No se duplicaron sus pruebas.

## Pruebas de esta entrega

- `tests/rf10-miembros-proyecto.test.cjs`: **11/11**. API TypeScript real con
  request simulado; componente compartido y formularios invocados con hooks/hosts
  RN simulados; QueryClient/InfiniteQueryObserver reales y API directorio con
  request simulado (20+1 miembros). Cubre opcionales, `[]`, fechas, paginación,
  nombres sin UUID/roles, confirmación, cancelación por vigencia, error sin PII
  cacheada, archivado, sesión, doble envío, incertidumbre e invalidación tardía.
- **146/146 focales/regresión**: RF10, RF09 gestión, RF05/06 espacios,
  RF12 etiquetas/responsables/subtareas, RF12/13/09 móvil, RF13 traslado e historial.
  Primer lote tuvo4 fallos por import nuevo FichaProyecto no registrado en el
  harness; se añadió ese host simulado y las dependencias nuevas de Espacio a
  fixtures existentes, sin debilitar aserciones. Segundo lote146/146 PASS.
- `npm run typecheck`, `npx eslint src`, `git diff --check`: PASS.
  No se repitió suite global ni lint de artefactos ajenos: el informe anterior
  conserva límites RF27/test429 y lint `.artifacts`, sin afirmar cierre de esas
  deudas. Tampoco se modificaron para esta entrega.
- Commit funcional **5f61d44**, local selectivo, sin push.
- Refuerzo posterior de aserciones en regresión acceso denegado: ficha y gestión
  no se montan ante403/404 aunque exista proyecto cacheado. **75/75** en ese
  archivo tras el refuerzo; commit **2966536**, sin cambios productivos adicionales.

## Continuidad operativa y límites

Metro20348 conservado, manifest SDK58/bundle/sourcemap HTTP200. Las seis fuentes
de aplicación afectadas coinciden con contenido HEAD5f61d44 en `sourcesContent`
(normalización únicamente CRLF/LF). Primera lectura de map asumía mapa plano;
la lectura correcta recorre `sections` de Metro y acredita seis coincidencias.
No se reinició ni duplicó ningún servicio.

IP Wi-Fi confirmada por ipconfig:192.168.11.110. Expo Go
`exp://192.168.11.110:8081`; QR existente
`.artifacts/metro-20261211-restart/expo-go-192.168.11.110.png`, SHA256
`16c2b3f7ebd38243c910115aafa7a1e07d276caabadc64584d938cf0eae3222c`.
Escaneo físico y conectividad desde teléfono no ejercitados.

API21528 escucha3007, GETespacios sin JWT401; PostgreSQL13440 escucha55432,
sin abrir conexión SQL ni consultar datos reales. Backend paralelo acredita
continuidad de PG/API. Sin listeners5173/8443 (webOFF).

No renderer RN nativo, GUI E2E, dispositivo Android/iOS, cuenta del propietario,
base real, escrituras SQL, migraciones ni push. QA general futura debe incluir:
ficha vacía/poblada/archivada, elegir más de una página, crear, omitir selección,
editar/agregar/quitar/vaciar/cancelar, permiso como MIEMBRO del espacio, error
de acceso, red incierta, teclado y tamaño de texto. No aprobación por HTTP200.

Sin cambios a Backend, IA/custodio/clave de historial, auth/perfil/notificaciones/
calendario/roles/salida, AdminWeb ni documentos de orquestación/diseño. RF23
existente e historial con bloqueo operativo anterior se preservan. Paleta,
tipografía y componentes institucionales actuales conservados; skill
frontend-design y docs Expo58 consultadas; DESIGN.md no existe. No se calculan
métricas ni se incorporan mocks en producción. Matriz anterior solo actualiza RF10.
