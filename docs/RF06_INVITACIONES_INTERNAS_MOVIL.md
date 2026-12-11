# Invitaciones internas — Android, etapa 2

## Recorrido implementado

- Administrador: Inicio → espacio → Invitar miembros. Correo de una cuenta ya registrada y rol Miembro/Administrador. La invitación se publica dentro de la app, sin correo externo.
- Destinatario: Inicio → Invitaciones → Recibidas → Aceptar/Rechazar → confirmación. Aceptar habilita «Abrir espacio aceptado» y actualiza los espacios de Inicio. No añade miembros a proyectos.
- Emisor: Inicio → Invitaciones → Enviadas. Solo pendientes vigentes propias en espacios donde conserva administración, según la API.
- Se conserva el acceso a aceptar códigos anteriores, separado del flujo interno.

## Datos y seguridad

Se consumen exclusivamente las rutas del contrato RF06/07 y JWT del cliente existente. La app no incluye fixtures ni datos de demostración. Recibidas no muestra el correo propio innecesariamente; Enviadas muestra el destinatario para distinguir invitaciones. Nombres y correos se presentan como texto React Native, nunca HTML o enlaces interpretados.

El indicador de Inicio usa `meta.total` del servidor, no el tamaño de la página. Las dos bandejas son paginadas (20 elementos por página), con controles manuales y estados de carga, vacío y error. No se muestran como historial: aceptadas, rechazadas y vencidas dejan de aparecer según el backend.

Las queries incluyen usuario, generación y versión de sesión; el cierre de sesión mantiene la limpieza global existente. Los coordinadores comprueban cuenta, montaje y foco antes de aplicar respuestas/callbacks. Hay cerrojos síncronos para evitar dobles envíos y confirmaciones repetidas. No hay reintentos automáticos de escrituras; ante resultado incierto se pide actualizar antes de intentar otra vez. 401 mantiene el flujo global de cierre/inicio de sesión. 403/404/409 se muestran sin revelar datos de terceros y refrescan los datos pertinentes.

Aceptar invalida invitaciones y listas/detalles del espacio de la cuenta vigente; el rol se relee del backend, no se fabrica desde la selección del cliente. Rechazar y emitir refrescan las invitaciones propias sin crear membresías. La administración se comprueba en el formulario existente y nuevamente en el servidor; esta etapa no incorpora directorio, cambios de roles existentes, expulsiones ni asignación de tareas.

## Actualización y límites

### Corrección de envío y horario (10/12/2026)

Tras confirmar la creación, el formulario se limpia y cierra automáticamente. Android muestra el aviso breve «Invitación enviada correctamente». Ante error se conserva el formulario, correo y rol; revalidar permisos no desmonta el borrador, pero bloquea nuevos envíos mientras no se acredite administración. Cuenta, foco, montaje y cerrojo síncrono siguen protegiendo respuestas tardías y dobles pulsaciones.

`lib/fechas.ts` distingue días civiles `YYYY-MM-DD` de instantes ISO con `Z`/offset. Invitaciones, tareas/subtareas y fecha de recepción de avisos se presentan en español sin segundos, mediante Intl y la zona IANA del dispositivo (respaldo explícito `America/Guayaquil`). Un instante sin zona, imposible o ausente no recibe una zona inventada. Ambas bandejas usan exactamente el mismo formateador de vencimiento. No hay correcciones manuales de cinco horas ni cambios de fechas persistidas.

El contrato declara `fechaLimite` como fecha-hora. Lista, Kanban, detalle/subtareas y calendario muestran también su hora local; un `YYYY-MM-DD` genuino conserva su día sin hora. Los formularios existentes eligen solo día: una **nueva selección** se convierte desde el inicio de ese día en la zona actual a ISO UTC. Si no se cambia el día de una tarea existente, editar otro campo conserva su instante y hora originales. El detalle muestra explícitamente la fecha-hora guardada. El selector informa que elegir otro día fija su inicio; no incorpora un editor de horas nuevo.

El calendario agrupa por día local. Su API sigue consultándose con días UTC del contrato: se amplían ambos bordes un día y se filtran filas a la ventana civil visible, evitando perder instantes cercanos a medianoche o DST. El total del servidor se identifica como total del **intervalo consultado**, no como una métrica recalculada del mes local. Se mantiene `vencida` del backend, incluso cuando difiera de una comparación con la hora actual. Las subtareas siguen fuera de la ruta calendario según contrato; se presentan sus fechas en el detalle. Los recordatorios push se programan en backend por instante: no se crean, reprograman ni desplazan avisos desde este cambio móvil. La fecha visible de recepción de notificaciones no pretende ser la fecha límite de la tarea.

Diagnóstico focal: antes se extraía el día UTC en tareas/calendario y se enviaba medianoche UTC desde un selector de día local; invitaciones usaba `toLocaleString` implícito. Eso acredita inconsistencias de presentación/entrada, **no** acredita una persistencia incorrecta ni la causa de un desfase real exacto de cinco horas. La verificación UTC/persistencia y el recorrido API real con dos cuentas corresponden al Backend paralelo. IA, helper horario del asistente, ChatScreen y métricas no se modifican.

Se relee al entrar/volver a la pantalla, al regresar la app al primer plano mientras la pantalla está enfocada, al actualizar manualmente y tras las acciones. El gesto de actualizar Inicio también refresca su indicador. No hay polling, push nuevo ni sincronización en tiempo real entre teléfonos. Si cambió algo en otro dispositivo, volver a la pantalla o actualizar permite consultar el nuevo estado.

Validación automatizada: pruebas focales con fetch ficticio, cliente HTTP/coordinadores reales, QueryClient real para invalidaciones y hooks/elementos instrumentados. Incluyen múltiples identidades, paginación, total del indicador, emisión, permisos, aceptación/rechazo, errores, confirmaciones y callbacks tardíos. No equivalen a renderer nativo, QA física Android ni un recorrido autenticado de dos cuentas reales. No se mutaron cuentas reales durante el desarrollo; la app mostrará los datos reales autorizados cuando la persona inicie sesión.
