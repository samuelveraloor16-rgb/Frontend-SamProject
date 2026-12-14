# Experimento móvil: repetición de tareas

Extensión opcional autorizada de creación/edición y cambio de estado, sin nuevo requisito ni cambio del DERCAS. Fuente backend: `docs/EXPERIMENTAL_RECURRENCIA_TAREAS.md` del repositorio Backend-SamProject, commit `70c764f1d8a86cc44b52784871df9b4842f37ad0`. Publicar código no habilita el servidor: **requiere migración backend y despliegue pendientes**.

## Interfaz y contrato

- Reutiliza el formulario de nueva tarea, el de edición, el campo de fecha y la hoja selectora existentes. Conserva tipografía, colores e identidad institucional; no rediseña pantallas ni añade dependencias.
- Sólo tareas principales: No repetir, Diariamente, Semanalmente o Mensualmente. No hay control/campos nuevos en subtareas ni tarea rápida; se conserva el flujo de un campo y máximo dos toques.
- POST `/api/v1/proyectos/:proyectoId/tareas` y PATCH `/api/v1/tareas/:id`: `recurrencia?: NO_REPETIR|DIARIA|SEMANAL|MENSUAL`, `zonaHoraria?: IANA`. Al activar/cambiar regla se obtiene la zona real del dispositivo con Intl, sin zona de servidor ni fallback silencioso. Si no puede resolverse, la UI solicita revisar ajustes.
- Activar requiere fecha elegida por el usuario, convertida con el formato preexistente a ISO con offset. No se asigna fecha automáticamente. Quitar fecha con regla activa exige elegir No repetir y guardar ambas modificaciones; no desactiva silenciosamente.
- Sin elección distinta a No repetir no se envía ningún campo nuevo: compatible con servidor anterior. Ante rechazo, timeout o respuesta que no confirma la regla solicitada se conserva el borrador y no se anuncia éxito ni se reenvía sin regla. Un resultado incierto exige volver a consultar antes de escribir de nuevo.
- PATCH omite fecha sin cambio en el valor original del control: editar título, etiquetas, responsable o desactivar no reenvía fecha. Si el usuario cambia el día, envía fecha explícita y el backend reinicia las anclas. No se envían `diaAncla`, `horaAncla` ni `proximaTareaId`. La zona guardada de una regla intacta se conserva, aunque el dispositivo tenga otra zona.
- Respuesta aditiva opcional: `recurrencia:{frecuencia,zonaHoraria,diaAncla,horaAncla}` y `proximaTareaId`. La ausencia de estos campos no inventa una configuración guardada.

## Completar y detener futuras repeticiones

El cliente sólo invoca PATCH `/api/v1/tareas/:id/estado` con `{estado:"HECHA"}`. El servidor decide y genera atómicamente la siguiente; el modal no crea tareas. No hay cálculo de próxima fecha, scheduler, backfill, serie global, IA ni métricas en cliente.

El detalle presenta la frecuencia guardada y consulta el ID de próxima mediante GET existente para mostrar su nombre y abrir el detalle actual. Conserva el mensaje: «Para detener próximas repeticiones, desactiva la repetición en la siguiente tarea pendiente». Editar/desactivar la original no modifica tareas ya creadas. Si la siguiente está hecha, se indica seguir su enlace hasta la pendiente; no se promete cancelar una serie global. Un 404 informa que fue retirada o no se tiene acceso, nunca que la repetición quedó detenida.

## Evidencia y límites

Pruebas focales/regresión con Node, transpilation TS, hooks/JSX y transporte **simulados**; no renderer nativo ni integración móvil→HTTP→PostgreSQL. Matriz separada: `MATRIZ_EXPERIMENTAL_RECURRENCIA.md`.

No despliegue, migración, cambio de servicios, backend, AdminWeb o documentos normativos. Sin validación Android/iOS física, E2E operativo ni acreditación de igualdad numérica móvil/asistente/AdminWeb. Los casos civiles mensuales/DST y la atomicidad real pertenecen al backend; estas pruebas móviles sólo verifican que no se altere su contrato.

Documentación consultada: Expo SDK58 (`https://docs.expo.dev/versions/v58.0.0/`), APIs y componentes ya presentes en la aplicación. Sin nuevas bibliotecas nativas.
