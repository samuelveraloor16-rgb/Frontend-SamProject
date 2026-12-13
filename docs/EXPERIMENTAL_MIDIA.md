# Mi día — experimento móvil

Autorización específica fuera de los RF originales. No modifica DERCAS/adendum,
no crea IDs RF ni cierra requisitos. Solo código fuente: **no desplegado**.

## Contrato y alcance

Referencia backend publicada: commit `07ea02587a2c5fab9e53a0c400ed27ed8b63bff6`,
`docs/EXPERIMENTAL_MIDIA.md`. Se consume exclusivamente el GET
`/experimental/mi-dia` bajo la base móvil `/api/v1`, con JWT y parámetros
`zona`, `grupo`, `page`, `pageSize`. Sin identidad, proyecto o espacio aportados.

- Tercera pestaña «Mi día»; Inicio, Bandeja y captura rápida no cambian.
- Selector Vencidas / Para hoy / Próximas. Solo se solicita el grupo visible;
  páginas de 20 bajo demanda (anterior/siguiente), sin descarga masiva.
- Conteo literal `meta.total`, no longitud ni suma de páginas. Página reemplazada,
  orden del servidor preservado. No calcula progreso, vencimientos ni subconjuntos.
- Próximas incluye futuras sin horizonte máximo y sin fecha; null se presenta
  como «Sin fecha». Padres y subtareas son filas, no unidades contables RF11.
- Título, prioridad, estado, fecha, proyecto y espacio visibles; subtarea indicada.
  Vencida proviene del booleano experimental, no se traslada a métricas/RF15.
- Detalle existente por ID: revalida GET tarea y proyecto antes de navegar,
  retira copia de tarea en caché y reutiliza el proyecto recién leído.

## Zona, privacidad y fallos

Se obtiene `Intl.DateTimeFormat().resolvedOptions().timeZone` y se valida con Intl,
aceptando zona con `/` o UTC resuelto realmente. Sin fallback UTC/Guayaquil ni
dependencias nuevas. Si no puede resolverse, se informa y permite comprobar de
nuevo; no se solicita el endpoint. Si servidor rechaza la zona, muestra error,
sin convertir la respuesta en vacío o probar otra zona.

Instantes presentados con `Intl.DateTimeFormat` en la zona aplicada; sin offsets
manuales ni límites de día calculados localmente. `corte` visible, no tiempo real.
Cada página tiene su corte independiente, como establece el servidor.

Estado exclusivamente en memoria, sin caché compartida ni persistencia: identidad
usuario + generación auth + tokenVersion, instancia por zona y activación; grupo y
página controlados por revisión. Blur/background/logout retiran datos y abortan
listado; resultados tardíos se descartan aun si el transporte ignora cancelación.
Foreground/foco releen la zona y crean una instancia nueva, nunca reciclan el
controller previo. No hay polling ni reintentos automáticos. Fallos de listado o
detalle purgan las filas/conteos; 401 utiliza además el cierre global existente.
404 de listado significa «aún no disponible», no ausencia de tareas; cambiar de
grupo no insiste en el servidor mientras ese estado siga vigente. Comprobación
manual o una nueva activación permiten intentar una lectura nuevamente.

## Diseño acotado

Skill `frontend-design` aplicada antes de implementar. Paleta institucional:
primary `#245B4A`, secondary `#DCE9DF`, tertiary `#D5C78E`, background `#F7F8F5`,
text `#34413A`. Tipografía nativa existente: título 24/600, tarea 16/600, cuerpo
14 con interlínea 22. Alineación izquierda, filas separadas por línea y selector
con selección subrayada/fondo secondary. Acciones mínimas 44; grupos adaptables
en varias líneas. Se conserva el logo del arranque y la navegación actual, sin
nueva marca ni rediseño. Revisión del plan: evitar nuevas tarjetas/gráficas o
resúmenes agregados, porque esta vista es una lista diaria de asignaciones.

## Evidencia y límites

Documentación consultada antes de APIs nativas: Expo SDK58 y AppState RN0.88.
Pruebas `tests/experimental-mi-dia.test.cjs`: serializer, cliente HTTP con fetch
simulado, zona y fechas reales Intl, controller con dobles de API, árbol JSX/hooks
simulados (no renderer nativo). Cubre grupos/páginas/conteos, errores y 404 de
runtime anterior, permisos, respuestas fuera de orden, limpieza, zona al volver,
campos mostrados y navegación por ID. No constituye UI→HTTP/PostgreSQL ni QA física.

Regresión focal: notificaciones/indicador y flujos móviles tarea rápida/Bandeja/
detalle. Typecheck, ESLint de `src` y `git diff --check`. Resultados exactos en la
matriz experimental separada. Sin pruebas masivas, backend ni servicios tocados;
sin cambios de DERCAS, orquestación, AdminWeb, IA, dependencias, datos o despliegue.
