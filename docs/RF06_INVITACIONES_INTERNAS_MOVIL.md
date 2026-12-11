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

Se relee al entrar/volver a la pantalla, al regresar la app al primer plano mientras la pantalla está enfocada, al actualizar manualmente y tras las acciones. El gesto de actualizar Inicio también refresca su indicador. No hay polling, push nuevo ni sincronización en tiempo real entre teléfonos. Si cambió algo en otro dispositivo, volver a la pantalla o actualizar permite consultar el nuevo estado.

Validación automatizada: pruebas focales con fetch ficticio, cliente HTTP/coordinadores reales, QueryClient real para invalidaciones y hooks/elementos instrumentados. Incluyen múltiples identidades, paginación, total del indicador, emisión, permisos, aceptación/rechazo, errores, confirmaciones y callbacks tardíos. No equivalen a renderer nativo, QA física Android ni un recorrido autenticado de dos cuentas reales. No se mutaron cuentas reales durante el desarrollo; la app mostrará los datos reales autorizados cuando la persona inicie sesión.
