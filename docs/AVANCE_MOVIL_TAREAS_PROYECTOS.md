# Avance móvil — Tareas y proyectos (Etapa A)

**02/12/2026 · Implementación focal de Fase 1: RF-09, RF-12, RF-13, RF-16 y RF-17.**

Alcance limitado a `Frontend-SamProject`. Sin cambios de backend, contrato, esquema,
dependencias, `.env` ni servicios. Al entregar inicialmente A, AdminWeb quedaba
pendiente de la especificación B. **Actualización 02/12/2026:** B documental y C
demo ya entregados por separado; C no implementa la Fase 5 funcional.

## Qué se corrigió

### Revisión focal A-R1…A-R4 (reanudación 02/12/2026)

Completadas las correcciones parciales recuperadas de la sesión interrumpida;
no se reimplementó A ni se inició B/C en aquella reanudación. **Estado en esa
entrega: revisión de Diseño y aceptación del orquestador pendientes**, conservado
como antecedente; no se acreditaba en dispositivo.

**Dictamen actualizado 02/12/2026: Diseño PASS estático de A-R1…A-R4**, según
`docs/diseno/AVANCE_MOVIL_TAREAS_PROYECTOS_2026-12-02.md`, sección de revalidación.
A queda cerrada en implementación/validación automática y revisión estática:
**32/32 PASS, typecheck exit0, lint focal exit0 sin avisos**. Son resultados ya
ejecutados, no reejecutados en esta sincronización documental. Persisten QA
Android/TalkBack/gestos y la falta de aceptación integral de RF/Fase1; el PASS
estático no acredita comportamiento nativo real. El hallazgo de edición A9
registrado abajo fue corregido después con autorización focal: **resultado
automático vigente 36/36 PASS, typecheck0 y lint focal0**, según la sección A9.

- **A-R1:** rápida con `ScrollView`, `keyboardShouldPersistTaps="handled"`,
  ajuste Android `height` y espacio inferior `48 + insets.bottom` usando
  safe-area ya instalado. Destino largo envuelve líneas. Guardar y envío por
  teclado conservan la misma guarda; `blurOnSubmit={false}`, sin cerrar teclado
  como paso previo. Estado accesible disabled coincide con bloqueo real.
- **A-R2:** POST 403/404 retira formulario y borrador protegido, bloquea otra
  alta en esa intención y reconcilia cachés/permisos del **contexto de origen**.
  Mensaje genérico persistente y salida manual a Inicio; 404 no acredita borrado.
  Volver a intentar exige salir y resolver otra vez el contexto, no repetir el
  POST desde el formulario denegado. Proyecto/lista no habilitan alta con data
  cacheada de una consulta fallida; denegación de lectura retira contenido.
  Red/5xx no se tratan como revocación: conservan borrador y aviso de resultado
  incierto, sin reintento automático.
- **A-R3:** se completa `useGuardaContexto` con montaje/foco React Navigation,
  parámetros y captura generacional **al enviar**. Las variables de cada
  mutación conservan destino y captura aunque cambien los callbacks de TanStack.
  Un resultado tardío invalida siempre el origen, pero no navega/anuncia ni
  modifica el borrador de otro contexto. Salir y volver tampoco revive una
  intención antigua. Alert de borrado abierto antes de salir no permite luego
  enviar desde otro contexto. No se promete cancelar una escritura remota.
- **A-R4:** Inicio solo abre rápida con espacio personal identificado en una
  consulta exitosa. FAB pendiente deshabilitado, texto «Cargando Bandeja…» e
  indicador; error con data cacheada no habilita apertura. Ya listo pasa un ID
  definido, sin selector adicional: abrir + Guardar siguen siendo dos acciones.
  FAB extendido crece con texto y limita ancho al viewport.

Se preservaron los ajustes pequeños recuperados del mismo incremento: Siguiente
avanza a Descripción, retorno accesible de selectores, etiquetas de 48 dp,
destino Bandeja veraz, errores moderados y calendario condicionado a fecha.
Su foco/contraste/alcance visual real sigue pendiente de Android/TalkBack.

**Archivos del ajuste focal (todos dentro de Frontend-SamProject):**
`src/screens/{CrearTarea,TareaRapida,Proyecto,Home}Screen.tsx`,
`src/components/{TareasContent,TareaFab}.tsx`,
`src/lib/{accionesProyecto,useGuardaContexto}.ts`,
`tests/rf12-rf13-rf09-movil.test.cjs` y este documento.

**Validación final focal de esta reanudación:**

| Comando local (sin instalaciones) | Resultado |
|---|---|
| `node --test tests/rf12-rf13-rf09-movil.test.cjs` | exit 0, **32/32 PASS** (18 previos + 14 focales nuevos; no sumar pasadas) |
| `.\node_modules\.bin\tsc.cmd --noEmit` | exit 0 |
| `.\node_modules\.bin\eslint.cmd` sobre los 9 archivos de código/prueba enumerados arriba | exit 0, **0 errores / 0 avisos** |

Pruebas nuevas: transiciones de handlers reales con dobles explícitos de hooks,
queries, mutaciones, navegación, Alert y accesibilidad; lógica pura y cableado.
Incluyen 403/404 con caché, red, cancelación, atrás/desmontaje, cambio de proyecto,
salir-volver, errores/éxitos tardíos, invalidación del origen y gate de Inicio.
**No hay renderer React/nativo ni scheduler React simulado**: los efectos y layout
no se ejecutan en el arnés; el hook de foco se contrasta por cableado y su guarda
por lógica pura. No son e2e ni pruebas de gesto/teclado real.

Historial de validación de esta reanudación: primer run 28/31 (tres asserts
cross-realm del arnés; corregidos normalizando objetos VM), typecheck exit 2
(refs de View recuperadas incompatibles con RN actual; corregidas a ComponentRef),
lint exit 1 (guardas/estado de contexto ajustados al patrón de hooks). Segundo
run 31/31 y typecheck exit 0; lint exit 0 con tres warnings de dependencias,
resueltos. Resultado final es **32/32**, no acumulación de esas pasadas.

Sin API real, escrituras/datos, SQL, Git, instalaciones, cambios backend,
contrato, configuración, dependencias ni servicios; PG/backend/Metro LAN intactos.
Paleta, Logo.png y contrato API conservados, sin métricas cliente ni roles nuevos.

### Implementación inicial A (antecedente)

1. **Alta contextual visible en proyecto (RF-09/RF-12).** Nueva pantalla
   `CrearTareaScreen` con `proyectoId` obligatorio en la ruta: usa
   `crearTarea(proyectoId, input)` y **nunca** `crearTareaRapida`. Título
   obligatorio (1–200, sin espacios externos); descripción, prioridad,
   responsable, fecha y etiquetas opcionales. `PENDIENTE` y `MEDIA` los aplica
   el backend: el cliente no envía estado ni cálculos. No se habilita nada
   hasta resolver el proyecto, y un proyecto archivado queda en solo lectura.
2. **Vacíos accionables y CTA contextual.** Proyecto: «Nueva tarea» al inicio
   del cuerpo y «Aún no hay tareas en este proyecto» con acción. Bandeja: «Tu
   Bandeja está vacía» + «Tarea rápida · Bandeja». Filtros sin resultados
   conservan «Limpiar filtros» y ya no sugieren que el proyecto está vacío.
   Kanban completamente vacío muestra **un solo** bloque de acción.
3. **Tarea rápida rotulada y en dos toques (RF-13).** `TareaFab` admite texto
   visible. Inicio muestra «Tarea rápida · Bandeja» con el espacio personal
   resuelto (sin selector intermedio): abrir + Guardar. En Bandeja el FAB usa
   su `espacioId` real y permanece deshabilitado si no existe. Se retiró el FAB
   rápido duplicado de Proyecto.
4. **Subtareas alcanzables (RF-12).** Pulsación corta en una tarjeta Kanban abre
   `TareaDetalle`, donde ya existe «Añadir subtarea» (un solo nivel). Mantener
   pulsado/arrastrar/cancelar no abre el detalle: la guarda de apertura se
   activa al iniciar el pan y se libera al terminar.
5. **Eliminar proyecto (RF-09).** Cliente `DELETE /proyectos/:id` (204) y acción
   al final del cuerpo, visible solo con `miRol === 'ADMINISTRADOR'` confirmado
   y `!esBandejaDeEntrada`. Rol desconocido/MIEMBRO no ven la acción. Alert
   nativo con el texto exacto (permanente, cascada, sin deshacer), «Cancelar»
   sin peticiones y guarda sincrónica contra doble envío. Solo el 204 navega y
   limpia cachés; el 403 del backend es autoritativo y retira la acción; el 404
   vuelve a destino seguro sin atribuir el borrado; red/5xx no se reintentan.
6. **Invalidación correcta (TanStack).** Tras crear: `tareas`, `proyecto`,
   `progreso`, `proyectos`, `proyecto-bandeja`, `bandeja-total`, `calendario`.
   Tras borrar: se **eliminan** las cachés del proyecto y se invalidan las
   colecciones afectadas. El panel RF-22 no usa caché: sus cifras siguen
   viniendo del backend.
7. **Errores coherentes.** 401 conserva el flujo global de sesión existente;
   403 «No tienes permiso para realizar esta acción.»; 404 «Este proyecto o
   tarea ya no está disponible o no tienes acceso.»; escritura sin confirmar
   «No pudimos confirmar el resultado. Actualiza la lista antes de intentarlo de
   nuevo.» sin éxito falso ni reintento automático.

## Archivos

Nuevos:

- `src/lib/fechaEntrada.ts` — conversión ISO ↔ «AAAA-MM-DD» (semántica idéntica
  a la del detalle, incluido el rechazo de fechas imposibles).
- `src/lib/accionesProyecto.ts` — validación de título, construcción del POST,
  gate de borrado, textos de Alert/error, claves de caché y guardas de gesto y
  de doble envío (lógica pura, sin React ni red).
- `src/lib/cacheTareas.ts` — aplicación de invalidaciones/eliminaciones TanStack.
- `src/screens/CrearTareaScreen.tsx` — alta contextual por proyecto.
- `tests/rf12-rf13-rf09-movil.test.cjs` — pruebas focales (18 iniciales; 32 tras revisión).

Modificados:

- `src/screens/ProyectoScreen.tsx` — CTA de cuerpo, vacío accionable, gate y
  Alert de borrado, sin FAB.
- `src/components/TareasContent.tsx` — acción proyecto/Bandeja separada, vacíos
  distintos, FAB rotulado solo en Bandeja.
- `src/screens/KanbanScreen.tsx` — toque a detalle con guarda de arrastre y CTA
  único de vacío.
- `src/screens/HomeScreen.tsx` — FAB extendido «Tarea rápida · Bandeja».
- `src/screens/TareaRapidaScreen.tsx` — destino visible real, guarda de doble
  POST, anuncio y textos de guardado.
- `src/screens/TareaDetalleScreen.tsx` — reutiliza `src/lib/fechaEntrada.ts`.
- `src/components/TareaFab.tsx` — texto visible, `testID`, deshabilitado.
- `src/components/PrimaryButton.tsx` — `testID`.
- `src/api/tareas.ts` — `CrearTareaInput.etiquetas`.
- `src/api/proyectos.ts` — `eliminarProyecto` (DELETE, 204).
- `src/navigation/types.ts` / `src/navigation/AppNavigator.tsx` — ruta
  `CrearTarea: { proyectoId: string }`.

`testID` estables añadidos: `proyecto-nueva-tarea`, `tarea-crear-titulo`,
`tarea-crear-guardar`, `inicio-tarea-rapida`, `tarea-rapida-guardar`,
`proyecto-eliminar`, `kanban-tarea-${id}`, `tareas-vacio-crear`,
`tareas-limpiar-filtros`, `kanban-vacio-crear`, `bandeja-tarea-rapida`.

## Plan de pruebas inicial ejecutado (antecedente)

Comandos locales (Windows, `Frontend-SamProject`):

| Comando | Resultado |
|---|---|
| `npx tsc --noEmit` | exit 0, sin errores |
| `npx expo lint` | exit 0, 0 errores / 0 avisos |
| `node --test tests/rf12-rf13-rf09-movil.test.cjs` | exit 0, **18/18** pruebas |

Cobertura de las pruebas focales (sin renderer, sin red real, `fetch` falso):

- Título obligatorio 1–200 y borrador que solo incluye campos contratados.
- Fecha `AAAA-MM-DD` válida e imposible (`2026-02-30`), sin enviar.
- Gate de borrado: ADMIN/MIEMBRO/rol desconocido/Bandeja.
- Texto exacto del Alert de borrado en cascada.
- Mensajes 401/403/404/red/5xx y resultado incierto.
- Claves de invalidación de creación/borrado y su aplicación TanStack.
- Guarda de apertura Kanban (arrastre bloquea, toque permite).
- Guarda sincrónica de doble POST.
- `crearTarea` (POST con etiquetas) y `eliminarProyecto` (204 y 403) contra
  `fetch` falso.
- Cableado: ruta `CrearTarea`, CTA/gate en Proyecto, vacíos y FAB por modo,
  Inicio con texto visible, rápida con un solo campo y Kanban con apertura.

Limitaciones declaradas: no se ejecutó la app en dispositivo/emulador ni se
usó un renderer React nativo; no se corrió ninguna suite global ni pruebas de
autenticación ya existentes. No se validó visualmente con TalkBack.

## Prueba manual pendiente (Expo Go, Android)

1. Proyecto de equipo → «Nueva tarea» → crear solo con título → 201 → se abre el
   detalle de la tarea creada; volver regresa al proyecto; la tarea aparece en
   Lista, Kanban y calendario con fecha (si se indicó).
2. Crear con descripción, prioridad Alta, responsable, fecha y dos etiquetas;
   comprobar que el detalle las muestra.
3. Proyecto con buscador/filtros sin coincidencias: solo «Limpiar filtros»; un
   proyecto realmente vacío muestra «Aún no hay tareas en este proyecto».
4. Inicio: FAB → escribir → Guardar (dos toques); confirmar que aparece en la
   Bandeja del espacio personal.
5. Bandeja de equipo: FAB rotulado crea en ese espacio.
6. Kanban: toque corto abre detalle y permite «Añadir subtarea»; mantener
   pulsado arrastra sin abrir; cancelar el arrastre no abre; hacer scroll no
   abre. Proyecto archivado: solo consulta.
7. Admin en proyecto que no es Bandeja: «Eliminar proyecto» → Cancelar no hace
   petición; confirmar una vez → vuelve al espacio, el proyecto desaparece de
   listas y contadores. Miembro y proyecto Bandeja no ven la acción.
8. Con backend detenido: crear/eliminar muestran el aviso de resultado incierto,
   sin éxito falso ni reintento automático. Con texto grande y teclado abierto,
    título, error y botón siguen alcanzables.

9. Tras revisión: Android con teclado abierto, texto grande, pantalla baja y
   nombres largos; Guardar alcanzable sin cerrar teclado, TalkBack/foco y FAB
   sin recorte. Solo pruebas manuales posteriores autorizadas, **no detener
   ahora** backend/Metro para simular errores.
10. Atrás/cambio de contexto durante crear/guardar/eliminar y respuesta tardía:
    no navega ni anuncia en otra pantalla; refrescar muestra resultado backend.
11. Permisos revocados/404 con caché: formulario/contenido retirados, salida a
    Inicio sin atribuir borrado; Inicio pendiente/error no abre rápida. Dos
    toques desde Inicio ya listo y Bandeja de equipo correcta.

## Pendientes y límites

- Diseño **PASS estático (02/12/2026)**; revisión visual/funcional real en Android
  pendiente. El estado anterior «Diseño pendiente» queda como historia de entrega.
- El estado anterior «AdminWeb B/C no iniciado» es histórico: B documental y C
  demo ya entregados; C tiene PASS estático de Diseño y de aislamiento backend,
  sin habilitar consola global real. Ver `AdminWeb-SamProject/docs/DEMO_PLATAFORMA.md`.
- No se tocaron RF-22 (métricas/panel), RF-23 (reportes), RF-27 (asistente),
  adjuntos, estimaciones IA ni esquema de base de datos.
- Riesgo conocido fuera de alcance: el selector de responsable del alta usa
  `proyecto.miembros` (C-05); no se amplió el contrato.

## Comprobación focal A9 — antecedente de solo lectura, 02/12/2026

En esa comprobación no se ejecutaron pruebas, app, API ni servicios ni se
modificó fuente. Se conserva el diagnóstico previo a la corrección autorizada
que se documenta a continuación; sus líneas corresponden a aquella versión.

### Edición en TareaDetalle: hueco de calendario confirmado por fuente

`src/screens/TareaDetalleScreen.tsx:194–218` construye los campos modificados,
incluida `fechaLimite`; `:233–238` llama `actualizarTarea` y, al éxito, ejecuta
`invalidarRelacionadas`. Ese helper (`:224–231`) invalida:

| Destino | Cobertura observada antes del fix |
|---|---|
| Detalle de tarea | `['tarea', tareaId]` |
| Listas y Kanban | `['tareas']`; sus claves están en `TareasContent.tsx:103–110`, `KanbanScreen.tsx:81` y `ProyectoScreen.tsx:65–67` |
| Proyecto y listado de proyectos | `['proyecto']` y `['proyectos']` |
| Progreso | `['progreso']`, incluyendo la clave usada en `ProyectoScreen.tsx:61–63` |
| Total Bandeja | `['bandeja-total']` |
| Calendario | **No invalida `['calendario']`** |

**Hueco funcional concreto:** el calendario usa una caché independiente
`['calendario', espacioId, desde, hasta]` (`CalendarioScreen.tsx:149–152`).
Editar fecha/título/responsable u otros campos de una tarea desde el detalle
no refresca esa caché mediante el helper. Un calendario ya cargado puede conservar
filas/datos anteriores hasta otro refetch; no se garantiza actualización inmediata
al volver. No es un fallo observado en Android: es la omisión verificable en
fuente. La mutación propia del calendario sí invalida `['calendario']` (`:154–160`),
pero eso no cubre la edición desde TareaDetalle. Tampoco figura
`['proyecto-bandeja']` en el helper, clave distinta usada en `TareasContent.tsx:125`.
**Estado en aquella lectura: no corregido ni cubierto como nueva prueba**;
después se autorizó el fix focal siguiente. No se calculan métricas RF-22 en este flujo cliente:
se envía PATCH y se invalidan/refrescan respuestas del backend.

### Corrección focal A9 autorizada — 02/12/2026

**Rectificado:** `src/screens/TareaDetalleScreen.tsx:241–250,532–538` captura
al enviar los metadatos `tareaId`, `proyectoId` y el `espacioId` de un proyecto
que corresponda realmente a la tarea, junto al PATCH de campos modificados.
Solo los cambios de tarea viajan a la API; los IDs de contexto no amplían el
payload. El callback de éxito usa las variables originales de esa mutación,
no el proyecto/espacio de una renderización posterior.

Reutiliza `invalidarClaves` de `src/lib/cacheTareas.ts` (sin modificarlo) con
`clavesInvalidacionTrasEditarTarea` en `src/lib/accionesProyecto.ts:159–177`:

- `['tarea', tareaId]`, `['tareas']` (listas, Kanban y filtros/páginas existentes).
- `['proyecto', proyectoId]`, `['progreso', proyectoId]`, `['proyectos']`.
- **`['proyecto-bandeja', proyectoId]`**.
- `['bandeja-total', espacioId]` y **`['calendario', espacioId]`**, cubriendo
  todas las ventanas de calendario de ese espacio.
- Si el detalle de proyecto no está resuelto o no coincide, no infiere espacio
  personal ni usa un ID ajeno: invalida los prefijos `['bandeja-total']` y
  `['calendario']`. La tarea/proyecto de origen siguen explícitos.

Una edición tardía refresca las claves del origen aunque cambien los callbacks
de TanStack; no navega a otra ruta ni muestra confirmación en otro contexto de
tarea/proyecto. No se limpian filtros, no se introducen métricas/actualización
optimista ni se cambia la navegación rápida. Las otras mutaciones de detalle
conservan su implementación: no se hizo refactor de toda la aplicación.

**Archivos del fix:** `src/screens/TareaDetalleScreen.tsx`,
`src/lib/accionesProyecto.ts`, `tests/rf12-rf13-rf09-movil.test.cjs` y este documento.
AdminWeb, backend, contrato, dependencias y APIs Expo/RN no se modificaron.
Es una corrección de lógica de caché sin cambios visuales; no necesita repetir
la revisión de Diseño estática ya aprobada.

**Validación ejecutada (una pasada de cada comando):**

| Comando desde Frontend-SamProject | Resultado final A9 |
|---|---|
| `node --test tests/rf12-rf13-rf09-movil.test.cjs` | **36/36 PASS, exit0**: 32 previas + 4 focales A9; no sumar pasadas |
| `.\node_modules\.bin\tsc.cmd --noEmit` | exit0 |
| `.\node_modules\.bin\eslint.cmd src/screens/TareaDetalleScreen.tsx src/lib/accionesProyecto.ts tests/rf12-rf13-rf09-movil.test.cjs` | exit0, 0 errores / 0 avisos |

Las nuevas pruebas ejecutan handlers del formulario interno real con dobles de
hooks/queries/API en el runner existente: verifican PATCH sin metadatos extra,
invalidación al éxito de todas las claves, calendario mensual/semanal, Bandeja,
filtros y datos conservados sin cálculos locales, respuesta tardía con origen
capturado y proyecto pendiente/discordante. No hay renderer, scheduler React,
peticiones reales ni acreditación de refetch/layout nativo. **QA Android sigue
pendiente**. Sin pruebas globales, Git, instalaciones, BD o servicios.

### Dos acciones y retorno real de Inicio/Bandeja

- **Inicio listo:** `HomeScreen.tsx:44–48,225–234` exige consulta válida e ID
  personal definido y abre directamente TareaRapida con ese ID (toque1), sin
  selector ni paso por la pestaña Bandeja. `AppNavigator.tsx:177–181` registra
  esa pantalla como modal.
- **Guardar (toque2):** `TareaRapidaScreen.tsx:71–79,105–108,179–201` usa el ID
  capturado y envía `crearTareaRapida`; `api/tareas.ts:67–72` conserva el destino
  explícito. La colocación en Bandeja la decide el backend según contrato.
  Escribir no añade un toque de acción; el envío por teclado comparte guarda.
- **Después del éxito:** se invalidan cachés y se ejecuta `goBack()`
  (`TareaRapidaScreen.tsx:73–79`): desde Inicio vuelve a Inicio; desde Bandeja
  vuelve a Bandeja. **No abre automáticamente la lista Bandeja al guardar desde
  Inicio.** Dos acciones significan guardar allí, no además visitarla.
- **Desde la pestaña Bandeja ya abierta:** `BandejaTabScreen.tsx:16–18,63`
  selecciona espacio personal, o el primero disponible si no hay personal,
  y pasa un ID real a TareasContent. Su FAB (`TareasContent.tsx:188,195–198,481–488`)
  abre rápida en ese espacio: abrir + Guardar. Entrar primero a Bandeja desde
  Inicio añadiría una acción, innecesaria por el FAB directo de Inicio.
- Conteo confirmado por cableado/lectura, **no por interacción física Android**.

### Cronología Expo/React Native — sin atribución retroactiva

En esta sesión de **reanudación A-R1…4**, antes del primer patch de fuente se
leyó `package.json` (`expo ~58.0.26`, RN0.88.1), se consultó
`https://docs.expo.dev/versions/v58.0.0/`, el índice `llms.txt` y la guía enlazada
`https://docs.expo.dev/guides/keyboard-handling.md`. Esto acredita la consulta
previa para las modificaciones realizadas en esa reanudación.
**No acredita retrospectivamente** la secuencia de la implementación inicial
de A ni de los fixes parciales heredados de la sesión interrumpida: no dispongo
de evidencia de consulta previa para esas ediciones. C fue React web, sin cambios
Expo/RN. Aquella sincronización fue solo documental; el fix A9 posterior cambia
únicamente lógica de invalidación y sus pruebas, no APIs nativas ni interfaz.
