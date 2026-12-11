# Segunda QA física: Miembros y presentación móvil

## Evidencia y límites del diagnóstico

El usuario declara **7 de8 comprobaciones aprobadas**, con eliminación todavía
no localizada. Se registra como declaración de QA física, no como prueba nueva
automatizada ni cierre de RF07.

Antes de editar: árbol limpio en `f2d217d`; Metro13536 entregó manifest/bundle/map
200, SDK58, ocho módulos iguales a HEAD y bundle SHA256
`66c2c881ed48df96d1a11c208e743b1c70013346807acde090b98bf469f0687a`.
Esto descarta un bundle viejo **en el servidor en ese corte**, no demuestra qué
versión conservaba el teléfono ni su identidad/rol/contexto efectivo.

La condición inspeccionada de eliminar es: administrador acreditado del espacio,
equipo no personal y persona distinta del actor. Los otros administradores
requieren además conteo global válido>=2 para habilitar la acción. Sin rol
acreditado o tras autodegradarse se ocultan las acciones administrativas. Cada
página sólo muestra sus propios miembros; otro objetivo puede estar en otra
página. La pantalla dedicada usa ScrollView, sin altura fija ni overflow oculto
en las fichas. No se atribuye la incidencia física a una causa no observada.

Hipótesis pendientes: actor ya MIEMBRO después de la prueba de autodegradación,
espacio personal/fila propia, objetivo en otra página, scroll/renderer o copia
local del teléfono. No se leyó DPAPI ni credenciales, no se consultaron cuentas
reales ni se alteró QA por HTTP. Se solicitó al agente Backend sólo el resultado
saneado de sus dos cuentas QA; no se afirma un recorrido autenticado propio.

## Cambio Miembros — commit separado `c342de1`

- «Eliminar miembro» pasa a ser la primera acción bajo nombre/correo/rol de otra
  persona elegible, en un control explícito destructivo de ancho disponible,
  `flexShrink:0` y mínimo48dp. Sin menús, gestos ni autoeliminación. Se explica
  brevemente por qué la acción no corresponde al espacio personal o a miembros.
- Se retira únicamente el botón Actualizar inferior. El superior refresca tanto
  directorio como permisos; se conservan pull-to-refresh, foco y las invalidaciones
  automáticas tras roles/bajas. La invitación no se trata como membresía.
- Confirmación con nombre, cancelar sin petición,409, permisos Backend,
  authgeneration, sesión/foco/cachés y abandono a Inicio permanecen intactos.
-18 pruebas focales PASS: truth-table de roles/personal/propio/otro, medidas
  declaradas del CTA, confirmación, refresco único, invalidaciones y callbacks
  tardíos/logout. **Son hosts/hooks simulados, no medición de píxeles ni prueba
  de clipping en Android físico.** Typecheck/lint de los dos componentes PASS.

## Inventario dirigido de pantallas (sin asistente)

Revisados los19 archivos no IA de `src/screens` y los componentes visibles que
usan. «Conservado» indica que no se retiró contenido funcional sólo para cambiar
un archivo. No se censuran nombres, correos, fechas, textos escritos por usuarios,
filtros ni datos de proyectos/tareas. IDs de navegación, permisos y claves de
caché permanecen internos y no se borran de API/BD.

| Pantalla/archivo | Información retirada o traducida | Conservado |
|---|---|---|
| Login | Errores API técnicos pasan por mensaje seguro; banner no muestra UUID/JSON/credenciales/stack. | Cuenta, contraseña/ojo, validación y login. |
| Registro | Mismo filtro de errores, sin tocar registro. | Nombre/correo/contraseña/confirmación y navegación. |
| Recuperación / Reset | Errores públicos saneados; no se encontró UUID/token mostrado. Sin cambio funcional. | Solicitud, enlace, contraseñas, incertidumbre y salidas. |
| Perfil / Cambiar contraseña | En PushControls se retira UUID de dispositivo; plataforma/ordinal legibles. Estado técnico sensible se sustituye por aviso seguro. Preferencias hablan de avisos del dispositivo y aclaran que la limitación de correo es de **avisos de tareas**. | Nombre/correo/foto, ojos, guardar, revocar y transferir. El código temporal sólo se muestra tras autorización explícita; no se elimina esa función ni se registran tokens. |
| Home | Sin identificadores de diagnóstico visibles; errores ya eran textos fijos. | Espacios, invitaciones, nombre y tarea rápida. |
| Espacio | Errores API saneados; no imprime ID. | Nombre, rol/total útil, proyectos y entrada Miembros. |
| Miembros | Un solo refresco y CTA explícito; sin UUID visible. | Directorio paginado, correos/roles, invitación y reglas RF07. |
| Invitaciones | Sin IDs visibles; mensajes ya eran públicos/sanitizados. | Recibidas/enviadas, espacio, rol, vigencia, aceptar/rechazar. |
| Aceptar invitación | Errores API saneados; token sigue sólo en lógica del enlace. | Aceptación legacy y navegación. |
| Proyecto | Errores API saneados, sin quitar métricas/acciones. | Nombre/fechas, progreso, tareas, panel, confirmaciones. |
| PanelProyecto | «Total contable»→«Total»; «Corte del servidor»→«Actualizado» con fecha. Se retiran detalles del reloj y jerga de corte. Reportes hablan de actualizar al descargar. | Todas las cifras Backend, barras, fecha, regla de no duplicar padres y limitación de ritmo. |
| Calendario | Se retira IANA/intervalo UTC/meta consultada y conteo de ese rango ampliado; se indica horario del dispositivo. | Fechas/tareas locales, mes/semana, selección y consulta original. No se recalculan cifras. |
| BandejaTab | Errores API saneados. | Espacio personal y Bandeja real. |
| Tareas | Componente TareasContent: «Progreso del backend»→«Progreso»; conteo sin «registros/backend». | Lista, filtros, páginas, orden y subtareas. |
| Kanban | Errores API saneados. | Tablero, estados, drag/drop y persistencia. |
| CrearTarea | Errores API/banner saneados, sin IDs impresos. | Proyecto requerido, título, responsable, fecha y etiquetas. |
| TareaDetalle | Selector de menciones sin identificadores visibles ni leídos por accesibilidad. Editor y lectura muestran @Nombre, con IDs canónicos sólo internos; sin nombre confirmado muestra @Persona. Aviso de reintento traducido sin claves técnicas. | Edición, comentarios/autor/fecha, identidad por ID confirmado, homónimos separados internamente, payload `@[id]`, límites, retry24h y publicación independiente. Editar dentro de la etiqueta la convierte en texto, nunca adivina otra identidad por nombre. |
| TareaRapida | Errores API saneados. | Máximo dos toques, campo único y Bandeja. |
| Chat / asistente | **Fuera de alcance, sin edición.** | Se preservan módulos y lógica IA; no se invoca Groq ni se ejecutan sus suites. El formatter de errores modificado no es utilizado por el asistente. |

### Saneamiento de errores

`mensajeDeError` y ErrorBanner filtran únicamente presentación técnica de errores
(UUID, JSON, stack, SQL, rutas/URL/credenciales y validaciones técnicas). Conservan
mensajes de negocio útiles en español y alternativas de sesión/permiso/red/cuota.
No cambian `ApiRequestError`, payloads, parsing HTTP, autorización ni el contenido
de entidades. Los textos de usuario no pasan por un filtro global.

### Recuperación: resultado Frontend, no entrega de correo

El flujo real coincide con el contrato: `POST /auth/recuperar {email}` público,
normalización trim/lower en la pantalla; `POST /auth/restablecer
{token,contrasenaNueva}` público; enlace `samproject://reset?token=<64hex>`.
Mocks verifican rutas/payload/auth:false y enlace, sin llamar SMTP. El contrato
especifica respuesta genérica aunque no exista la cuenta o falle SMTP:200 no es
un recibo de entrega. No se encontró una causa Frontend de «no llega el correo»;
el diagnóstico y operación de correo corresponden al Backend paralelo. Por ello
no se inventó un arreglo de recuperación ni un commit funcional de ese flujo.

## Pruebas y pendientes

-57 casos focales distintos PASS:18 Miembros,20 presentación/editor,10 lectura de
  comentarios,2 UI panel,4 recuperación/enlace,1 UI preferencias y2 publicación
  incierta/callbacks tardíos. Se ajustó una expectativa de texto antiguo del aviso
  de reintento y se reejecutó sólo ese caso. No es una suite general ni IA/SQL.
- Typecheck/lint de `src` y diff-check PASS. Mocks exclusivamente en tests.
- Evidencia ignored `.artifacts/rf07-segunda-qa/`: TAP/logs, verificación bundle
  final con fuentes HEAD/config IP/SDK y QR anterior reutilizado.
- Pendientes: observar en teléfono la cuenta/rol/contexto y CTA de eliminación,
  texto grande/TalkBack/teclado y edición de menciones; confirmar recepción real
  del correo con Backend. Los homónimos no se resuelven por texto libre: sin datos
  adicionales autorizados, el selector recomienda confirmar con la persona.
- Sin secretos, credenciales, mutaciones de cuentas, dependencias, imágenes nuevas,
  Backend/AdminCaddy/IA/docs de orquestación ni push. Logo y paleta conservados.
