# RF22 — Panel móvil por proyecto (entrega local, 26/11/2026)

## Actualización v1.8.2 — extensión compatible

La nota histórica inferior sobre ausencia de desglose queda superada en fuente:
Backend público `3f93e50` y contrato §11 v1.8.2 añaden dos conteos descriptivos
al mismo GET. El runtime anterior **no tiene la extensión desplegada**: hasta un
despliegue futuro el panel indica «Desglose de tareas y subtareas no disponible».
La pareja solo se muestra si ambos son enteros seguros no negativos; ausencias,
respuestas parciales o valores inválidos no inventan ceros ni impiden presentar
el resto válido. La pareja 0/0 real sí se muestra. No se compara con `total`.

«Tareas principales» incluye padres con subtareas; «Subtareas» cuenta hijas.
El total y progreso siguen contando unidades de trabajo, excluyendo padres con
subtareas. Por ello no se presenta la suma como total. Sin nuevos endpoints ni
cálculos de negocio. Visualmente se reutilizan textos y sección del panel, sin
rediseño. Pruebas focales con transporte y hosts simulados cubren caso 2/2/3,
cero, runtime antiguo, incompletos, inválidos y errores existentes. No acreditan
render nativo, despliegue ni igualdad móvil/asistente/AdminWeb. Ritmo sigue no
disponible y RF29–34 retirados no se reactivan.

Validación de esta actualización: `node --test tests/rf22-panel.test.cjs
tests/presentacion-segura.test.cjs` 28/28; `npm run typecheck` y `npx eslint src`
sin errores. `npm run lint` global falla por 11 errores `no-undef` en scripts
preexistentes de `.artifacts`, ajenos a este cambio. No se ejecutó QA física.

Base comprobada: `fb6df597f806f1beccf7ece596f1ab9fcde2e066`, árbol inicialmente limpio. Solo cambios en Frontend-SamProject; sin staging, commit ni push.

## Archivos

- `src/api/metricas.ts` (nuevo): tipos, GET dedicado y GET detalle para nombre/archivo; plazo de 15 s sobre cabeceras y cuerpo, Bearer inmutable y validación de shape/rangos.
- `src/lib/PanelProyectoController.ts` (nuevo): controlador local por proyecto/sello de sesión, sin caché compartida; carga, actualización y purga ante errores/acceso perdido.
- `src/screens/PanelProyectoScreen.tsx` (nuevo): panel solo lectura y gráficas primitivas, integración de foco y AppState.
- `src/screens/ProyectoScreen.tsx`: enlace accesible «Ver panel del proyecto»; conserva el resto de la pantalla.
- `src/navigation/types.ts`: ruta tipada `PanelProyecto` con solo `proyectoId`.
- `src/navigation/AppNavigator.tsx`: registro autenticado de la ruta con React Navigation existente, sin migrar a Router.
- `tests/rf22-panel.test.cjs` (nuevo): API, controlador, presentación y harness de hooks/hosts simulados.
- `docs/RF22_PANEL_MOVIL.md` (este informe).

## Implementado / semántica

RF22 móvil por proyecto: avance destacado, total contable, barras de pendientes/en curso/completadas, trabajo pendiente y vencidas separado. Skill `frontend-design` aplicada: paleta institucional, Georgia existente para jerarquía, texto legible y desplazable, controles de al menos 44 dp (entrada 48 dp), progreso con valor accesible, barras con nombres/cifras y no solo color. Sin imágenes nuevas ni modificaciones del logo institucional existente. `docs/diseno/DESIGN.md` no existe en el workspace.

Se consume contrato v1.8 §11: `GET /proyectos/:id/metricas`, bare, sin query/body; baseURL existente ya contiene `/api/v1`. ID codificado como segmento. Todos los números son literales del endpoint, no del listado de tareas, RF11 cacheado ni del detalle de proyecto. No se suman estados, no se reconstruyen progreso/trabajoPendiente/vencidas, ni se validan mediante fórmulas de negocio. Validación de conteos enteros seguros no negativos, límite individual por total y progreso finito 0–100. Fixtures deliberadamente independientes verifican ausencia de recomposición; no representan una población backend válida ni una prueba de coherencia integral.

La única división de conteos es geometría de anchura de barras respecto de total; no se presenta como otro porcentaje. Progreso usa directamente el porcentaje dado. Pendientes = sin iniciar (`PENDIENTE`), trabajo pendiente incluye en curso, vencidas no es un cuarto estado. Explicación RF11 de subtareas/padres sin duplicación. El corte `calculadoEn` se muestra como fecha/hora del servidor convertida a hora del dispositivo, no como tiempo real. La regla de vencidas se explica como día local del servidor, sin cálculos con reloj móvil. Ritmo se rotula no disponible, no como cero; sin serie histórica inventada.

Nombre y archivo se obtienen por GET detalle real, con Bearer capturado y plazo; no se confía en parámetros de ruta para archivo/autorización. Solo se usan `id`, `nombre`, `archivado`: sus métricas RF11 no condicionan ni reemplazan valores del panel. Ambas lecturas deben confirmarse para presentar el panel. Son solicitudes independientes: archivo puede cambiar entre ambas; no se promete instantánea conjunta ni revocación inmediata.

## Estados y aislamiento

- Carga inicial sin ceros/defaults. Vacío únicamente tras respuesta confirmada con `total: 0`.
- Actualizar manual; nueva lectura al recuperar foco y al volver AppState activo mientras la pantalla está enfocada.
- Al actualizar, desenfocar o pasar a segundo plano se retiran las cifras anteriores. Error, timeout/red, 429 y respuestas inválidas no restauran el corte anterior. Reintento explícito, sin retry automático.
- 404/403 de cualquiera de las consultas purga datos y muestra aviso genérico, sin repetir mensajes privados; permite reintentar o volver al inicio. No distingue eliminado de acceso perdido.
- Proyecto archivado muestra aviso de solo lectura; este panel no ofrece escrituras ni acciones de tareas.
- Instancia por proyecto + usuario + generación + versión de credencial. Respuestas tardías de sesión anterior (incluso misma cuenta), proyecto anterior, blur/desmontaje o consulta reemplazada no publican datos ni invalidan otra sesión.
- 401 del Bearer capturado no usa cierre global de `request`; el controlador invoca cierre solo si el sello sigue vigente, siguiendo RF21/AuthContext.
- Invalidar una lectura no garantiza cancelar el transporte: puede terminar hasta el plazo de 15 s, pero se descarta su resultado. Se elimina el listener AppState al perder foco/desmontar; no hay persistencia, logs privados ni caché global del panel.
- Sin conexión no se garantiza detectar revocaciones; el texto pide reintentar y no presenta snapshots como actualizados.

## Verificaciones ejecutadas (offline)

Desde `Frontend-SamProject`:

| Comando | Resultado |
| --- | --- |
| `node --test tests/rf22-panel.test.cjs` | 13/13 pasan |
| `node --test tests/*.test.cjs` | 221/221 pasan (incluye las 13; no sumar) |
| `npm run typecheck` | Correcto, sin errores |
| `npm run lint` | Correcto, sin errores ni warnings |
| `git diff --check` | Correcto; Git puede avisar conversión LF→CRLF por configuración previa |

Pruebas: ruta/baseURL/codificación/payload/Bearer, errores sin retry, timeout de fetch/cuerpo y respuestas/401 tardíos; shape/rangos; carga/vacío/archivo, doble actualización, red/429/404 y purga, reintento, sesión misma cuenta/logout/desmontaje/blur, proyecto A→B, reactivación y consulta antigua. UI con hosts/hooks simulados verifica cifras literales, geometría, nombres y valor accesible de progreso, vacío, actualización/errores, archivo, salida al inicio y limpieza de listener. Registro/conexión de navegación y clave por proyecto/sello se verifican estructuralmente; no es un recorrido nativo completo.

Lecturas previas: AGENTS raíz/local, DERCAS DOCX, Adicendum, contrato §11, fases/estado y patrones RF21. Documentación SDK58 consultada: `https://docs.expo.dev/versions/v58.0.0/` (RN 0.88). Sin nuevas APIs Expo nativas, paquetes ni instalaciones.

## Límites y pendientes conservados

- Endpoint backend implementado solo local, no desplegado: no se arrancó backend ni se enviaron requests reales. Las pruebas usan dobles/fetch simulado; no acreditan SQL, aislamiento, concurrencia ni rendimiento reales.
- Panel consumidor de una única fuente backend; **no** se verificó coherencia integral con IA/AdminWeb, aún no implementados. RF22 global no se declara completo.
- Sin builds/APK/exportaciones ni pruebas físicas Android/iOS, lectores de pantalla, texto grande o capturas visuales nativas. Layout con scroll, sin alturas fijas de texto ni truncamiento de contenido del panel; validación física pendiente.
- No se tocaron backend (bloque1 local preservado), AdminWeb, contratos ni documentos de orquestación/diseño. Sin RF23, reportes/exportación, IA o ritmo.
- RF19/RF20/RF21 y sus pendientes de aceptación/operación siguen abiertos; suite previa preservada. SMTP continúa no operativo: esta entrega no habilita correo, push ni migraciones reales.

## Incremento de presentación — 11/12/2026

Base comprobada: `7eddc9f5d1d879e240e4fd37b044902a28a12b44`, árbol limpio antes de editar. Solo cambios en `Frontend-SamProject`; sin backend, IA, AdminWeb, contratos, orquestación ni diseño. `docs/diseno/DESIGN.md` sigue sin existir; skill `frontend-design` aplicada conservando paleta y componentes.

### Cotejo acotado del panel contra los cinco puntos

| Punto | Estado | Detalle |
| --- | --- | --- |
| Progreso | Cubierto | `progreso` literal del backend como cifra, riel y `progressbar` con valor accesible; no se recalcula. |
| Total de tareas y subtareas | Parcial | Solo existe el `total` compuesto de la población RF11 (tareas sin subtareas + subtareas). No hay conteos separados de tareas y subtareas en v1.8 §11: no se derivan de listados paginados ni se añaden campos/endpoint. Pendiente Backend. |
| Pendientes / en curso / completadas / vencidas | Cubierto | Los cuatro valores literales; vencidas se marcaba solo como texto y ahora además como subconjunto visual. |
| Gráficas y estadísticas existentes | Parcial | Barras de estado y progreso; sin serie histórica ni ritmo (no disponibles). Se añade composición pendiente/vencidas; no se introducen librerías ni cálculos nuevos. |
| Composición, estado vacío y avisos | Reforzado | Texto de población explícito, vacío real más claro, aviso de no tiempo real y ritmo no disponible conservados. |

### Cambios de presentación (solo `PanelProyectoScreen.tsx`)

- Bloque «Trabajo pendiente y vencidas»: riel con tramo de trabajo pendiente medido sobre el `total` del backend y banda interior de vencidas. La banda se rotula como subconjunto ya incluido que no se suma; el texto aclara que no es un estado adicional y que no se recalculan porcentajes ni métricas.
- Leyendas con cifras crudas («Trabajo pendiente: N de total», «Vencidas: N · subconjunto ya incluido, no se suma») y contenedor accesible con etiqueta que declara conjunto y subconjunto; los elementos puramente gráficos quedan ocultos a lectores de pantalla.
- Composición de la población reforzada en progreso y en «Tareas por estado»: tareas sin subtareas y cada subtarea; una tarea con subtareas no se cuenta aparte.
- Estado vacío solo tras `total: 0` confirmado, explicitando que el servidor confirma cero pendientes, en curso y vencidas.
- Nota de ritmo ampliada a «no disponible; este panel no calcula ni estima fechas».
- Geometría centralizada en `ancho(valor, base)` con base 0 → 0 y acotado 0–100, sin crear valores de negocio.

### Verificaciones de este incremento

| Comando | Resultado |
| --- | --- |
| `node --test tests/rf22-panel.test.cjs` | 15/15 pasan (13 previas + 2 nuevas) |
| `node --test tests/presentacion-segura.test.cjs` | 11/11 pasan (regresión directa del panel) |
| `npm run typecheck` | Correcto |
| `npx eslint src` | Correcto, sin errores |
| `git diff --check` | Correcto; aviso LF→CRLF por configuración previa |

Las dos pruebas nuevas acreditan etiqueta accesible del conjunto/subconjunto, leyendas literales, anchuras como geometría (`67/81` y `4/67`), único porcentaje visible (el del backend) y ausencia de banda, porcentajes derivados o `NaN` con población cero. No se ejecutaron fixtures de base de datos, E2E Android ni QA física.

### Límites que siguen abiertos

- Desglose separado tarea/subtarea: no existe en el contrato canónico; requiere decisión y campos de Backend. No implementado aquí.
- Igualdad numérica móvil/asistente/AdminWeb: no certificada; no se ejecutaron las tres superficies sobre la misma instantánea.
- Ritmo y estimación: no disponibles por contrato; el panel no los simula.
- QA física, lectores de pantalla reales y capturas nativas: pendientes.
