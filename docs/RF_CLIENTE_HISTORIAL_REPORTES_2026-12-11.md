# RF originales: cotejo cliente e historial/reportes

## Cambio de alcance autorizado — 11/12/2026

RF29–RF34 quedan **RETIRADOS DEL ALCANCE ACTIVO, NO APROBADOS**, sin renumerar
ni considerarlos satisfechos por la consola global. Las filas29–34 inferiores
son registro histórico del alcance original. La versión workspace recuperable
es el ancestro público AdminWeb `d7e439e63b4f181faa1a79d448eff71dbba1e82f`.
AdminWeb conserva solo operación global real con identidad operadora y
capacidades independientes, no un rol que herede ADMIN del móvil.

RF01–RF28 conservan sus estados y limitaciones: este bloque no implementa ni
aprueba requisitos móviles ni modifica su código. No se modifica DERCAS raíz
desde este rol. Informe vigente en AdminWeb
`docs/RETIRADA_WORKSPACE_GLOBAL_ONLY_20261211.md`.

## Cotejo histórico (RF01–RF28 conservados; RF29–RF34 retirados después)

11 diciembre 2026. Cotejo acotado, **no auditoría exhaustiva ni aprobación**.
Toda QA física Android/iOS aplazada hasta completar RF originales. RF07 y
aceptaciones anteriores permanecen abiertos; no impiden este avance autorizado.

Fuentes: AGENTS raíz/cliente, DERCAS DOCX (`word/document.xml`), adicendum1.2,
CONTRATO_API §15/16.6, tablero, Engram162/154 completos, código cliente e informe
Backend `RF_ORIGINALES_HISTORIAL_REPORTES_2026-12-11.md`. DESIGN.md no existe;
skill frontend-design aplicada con componentes y paleta institucional existentes.

## Matriz cliente (no cierre global de RF)

Completo = recorrido implementado observado en código/pruebas existentes;
parcial = falta funcionalidad o evidencia operativa; pendiente = superficie no
implementada/acreditada. No se atribuyen las pruebas anteriores a este turno.

| RF | Estado cliente | Evidencia/límite principal |
|---|---|---|
| 01 | Completo técnico | RegistroScreen; generación de espacio corresponde al backend. |
| 02 | Completo técnico | Login/AuthContext, salida e invalidación servidor; sin revalidación real aquí. |
| 03 | Parcial | Recuperación/restablecimiento existentes; entrega SMTP real pendiente. |
| 04 | Completo técnico | Perfil nombre/foto/contraseña; QA física aplazada. No modificado. |
| 05 | Completo técnico | Inicio/espacio personal/Bandeja backend; sin creación nueva aquí. |
| 06 | Completo técnico | Espacios e invitaciones internas aceptar/rechazar; no modificado. |
| 07 | Completo técnico, aprobación abierta | Directorio/roles/quitar/salir existentes; QA física aplazada. |
| 08 | Parcial global | Flag por espacio y gates; ocultación en todos los clientes no acreditada. IA pausada. |
| 09 | Completo técnico | Crear/editar/archivar/desarchivar/eliminar con confirmación. |
| 10 | Completo técnico cliente, aprobación física pendiente | Ficha con nombre/descripción/fechas/miembros; creación/edición con selección paginada del espacio y reemplazo contractual de miembros del proyecto. Evidencia y límites: [RF10_MIEMBROS_PROYECTO_2026-12-11.md](RF10_MIEMBROS_PROYECTO_2026-12-11.md). No modifica roles del espacio ni responsables RF12. |
| 11 | Completo técnico cliente | Progreso presentado desde servidor; no certifica igualdad tres superficies. |
| 12 | Completo técnico formularios; presentación parcial cotejada | Lista presenta nombres de etiquetas de tareas/subtareas; resumen de subtareas presenta prioridad y aviso textual de vencida. Kanban presenta nombres de etiquetas en una línea truncable y completos en etiqueta accesible/detalle, sin cambiar altura ni gestos. [Cotejo RF12/RF16/RF22](RF12_ATRIBUTOS_COTEJO_2026-12-11.md). Conserva solo raíces y acceso a hijas mediante detalle; no se acredita cada atributo en todas las vistas ni QA física. |
| 13 | Completo técnico | Captura de un campo a Bandeja y mover familia; pruebas de dos toques previas, sin nueva QA física. |
| 14 | Completo técnico | Mutación estado, invalidación y lista/Kanban/progreso existentes. |
| 15 | Completo técnico cliente | Vencida del backend destacada, no estado editable. |
| 16 | Completo técnico | Lista/filtros/búsqueda existentes. |
| 17 | Completo técnico | Kanban y arrastre existentes; gesto físico diferido. |
| 18 | Completo técnico | Mes/semana y abrir tarea existentes; QA física diferida, no cambios aquí. |
| 19 | Completo técnico, QA física pendiente | Comentarios/menciones y marcado individual conservados; bandeja abre los cinco eventos existentes con revalidación. Backend acredita productores en PG QA aislado; cliente nuevo solo probado con transporte simulado. |
| 20 | Parcial | Recordatorios internos automáticos desplegados por Backend57529b1, sin equivalencia a push nativa. FCM/APNs, development build y entrega con app cerrada Android/iOS pendientes. |
| 21 | Parcial | Bandeja/filtros servidor/paginación/refresco foco-foreground e indicador `meta.total` backend. Internos siempre activos, preferencias externas conservadas y ocultas; correo/dispositivo no disponibles. [Evidencia RF19–21](RF19_RF21_BANDEJA_2026-12-11.md). |
| 22 | Parcial global | Panel móvil con progreso, total, pendientes/en curso/completadas y vencidas canónicas; vencidas se presentan como subconjunto visual no sumable del trabajo pendiente y el estado vacío real se explicita. Sin desglose separado tarea/subtarea en el contrato v1.8 §11 (pendiente Backend) y sin ritmo. Igualdad móvil/IA/AdminWeb no certificada. |
| 23 | Completo técnico cliente | Descarga binaria PDF/CSV, compartir, cancelar, errores y temporales existentes; regresiones nuevas pasan, sin hoja nativa real. |
| 24 | Parcial | Chat por proyecto; entrada por espacio no acreditada. IA no modificada. |
| 25 | Parcial global | Presentación de herramientas existente; cobertura/igualdad general no certificada, IA pausada. |
| 26 | Completo técnico frontera cliente | Chat solo consulta; no revalidación del proveedor aquí. |
| 27 | Parcial global | Historial de sesión existente; un test429 pendiente en archivo IA excluido. |
| 28 | Parcial global | Mensajes de insuficiencia existentes; estimación pública/cobertura histórica no acreditada. |
| 29 | Implementado técnico cliente, aceptación pendiente | AdminWeb `d9a6ab1`: login/JWT conservados, navegación/lista solo ADMIN y gate de detalle por rol vigente del espacio antes de consultar proyectos; miembro recibe aviso403 UI. No se afirma403 HTTP en lecturas compartidas con móvil. 15 pruebas focales cliente/SSR pasan, sin GUI ni PG nuevos en sesión cliente. Web OFF. [Evidencia AdminWeb](../../AdminWeb-SamProject/docs/RF29_RF31_SUPERVISION_2026-12-11.md). |
| 30 | Pendiente AdminWeb | No hay gestión real miembros/roles en consola por espacio. Móvil no la sustituye. |
| 31 | Supervisión cliente implementada, parcial global | AdminWeb `e3f1d4e`: proyectos paginados/archivados y métricas canónicas RF22 (progreso/pendientes/enCurso/hechas/trabajoPendiente/vencidas/total) con gráficos accesibles. Mismo endpoint móvil, sin sumas cliente; ritmo explícitamente no disponible por cobertura no acreditada y503 sin ceros. Igualdad real móvil/IA/web y QA interactiva pendientes; IA intacta. [Evidencia AdminWeb](../../AdminWeb-SamProject/docs/RF29_RF31_SUPERVISION_2026-12-11.md). |
| 32 | Pendiente AdminWeb | Configuración/límites del asistente sin interfaz real por espacio acreditada. |
| 33 | Pendiente AdminWeb | Sin descarga de reportes real por espacio; demos/operación global no cuentan. |
| 34 | Pendiente AdminWeb | Sin lector real por espacio; historial móvil Fase3 no sustituye este RF. |

Historial móvil no tiene RF numerado propio: corresponde al orden Fase3.
Adjuntos Fase3 sin RF propio: cliente parcial preparado posteriormente en
`ADJUNTOS_FASE3_CLIENTE_2026-12-11.md`. Consulta real bajo demanda, sin lista
vacía ante error. Operación continúa bloqueada: backend parcial c8048f8 no
desplegado, SECRET/esquema y storage/scanner/workers pendientes. No se habilitan
carga, apertura o eliminación ni se inventan capacidades. No se intervino Fase5.

## Brecha real implementada

No existían cliente API ni pantalla de actividad móvil. Ahora Proyecto y
TareaDetalle abren `Historial`, ruta autenticada de solo lectura. GET exclusivo
`/proyectos/:id/historial` o `/tareas/:id/historial`, límite20 fijo, cursor opaco
sin interpretar, sesión/recurso separados, transporte cancelable. TanStack
descarta la caché al desmontar por pérdida de foco; volver consulta desde el
principio. Actualizar/pull-to-refresh reinician corte y páginas; invalidación de
consulta activa reconsulta secuencialmente con el nuevo cursor servidor.

Lista cronológica en orden servidor, fecha local mediante utilidad existente,
acción/campos/estados traducidos por allowlist. Actor solo Usuario, Usuario no
disponible o Sistema, nunca nombres inventados, UUID visible ni snapshots
sensibles. Movimiento no muestra IDs de proyectos. Sin contenido JSON arbitrario.
Vacío, carga,400(cursor inválido→actualizar),401/403/404(retira datos y acceso),
429 y503 con mensajes seguros. Archivados conservan lectura, sin botones write.
No se calculan métricas ni se implementa consulta de recursos eliminados.

**Límite operativo:** Backend informa que el launcher no provisiona
`HISTORIAL_CURSOR_SECRET`. Requiere configuración independiente servidor por el
responsable operativo. Sin fallback JWT/clave cliente. No se afirma historial
usable en API3007 ni503 real observado: no se ejecutó GET autenticado allí.

## Reportes conservados, sin reimplementación

`ReportesProyecto`, `api/reportes`, `ReporteController`, `ReportesTemporales` y
`expoReportes` ya implementan RF23. GET PDF/CSV sin query ni recálculo; bytes
servidor con límites/headers; cancelación; guardas de sesión/proyecto; compartir
mediante Expo58; cuotas y limpieza limitada a archivos propios. La hoja devuelve
Promise<void>, no prueba guardado/compartido; se conserva el mensaje honesto y la
retención de archivos ofrecidos. No se modificó código de reportes ni dependencias.
Docs Expo58 y Sharing58 consultadas, APIs existentes conservadas.

## Verificaciones de este turno

- 10 pruebas nuevas `tests/historial-lectura.test.cjs`: API TypeScript real y
  QueryClient/InfiniteQueryObserver reales con **fetch simulado**, paginación,
  UTC, scope/caché/foco, invalidación/reset, cancelación/sesión, errores y
  presentación. Componentes RN invocados con hooks/hosts simulados; no renderer
  nativo ni GUI, Nest/JWT/Prisma/SQL nuevos.
- 117/117 focales/regresión antes de dos pruebas finales de lifecycle añadidas;
  suite final completa **958/959**, incluyendo las10 nuevas y27 de reportes/
  temporales. Único fallo: `rf27-http-origin-race.test.cjs`, «error429 conserva
  normalización y no cierra Auth», también documentado en tablero antes del
  turno; no se tocó IA para repararlo. No suite global totalmente verde.
- Primer global tuvo dos fallos (incluía RF19 por ubicación del botón en chequeo
  estático). Se reubicó entrada de historial después de comentarios, conservando
  aserciones RF19; siguiente global958/959. Primer typecheck y lint detectaron
  null de ListEmptyComponent y setState directo en effect, corregidos.
- `npm run typecheck`, `npx eslint src`, `git diff --check`: PASS.
  `npm run lint` global falla11errores en siete scripts `.artifacts` ajenos
  (Buffer/__dirname no-undef), no en src. No se modificaron esos artefactos.
- API LAN GETespacios sin JWT401; Metro manifestSDK58/bundle200 con módulos
  HistorialScreen/presentarRegistro. No prueba de Android/iOS ni sesión real.
- Backend21528/PG13440/Metro20348 preservados. Sin listeners5173/8443. Sin escrituras
  en DBreal/QA, reinicios, nuevas cuentas, IA, web global, push ni docs/orquestación.

Expo Go `exp://192.168.11.110:8081`; QR existente
`.artifacts/metro-20261211-restart/expo-go-192.168.11.110.png`.
API `http://192.168.11.110:3007/api/v1` (LANdesarrollo; HTTPSproductivo pendiente).

Contrato y marca respetados. Commits locales selectivos, sin push. Todas las
aprobaciones y QA físicas previas siguen abiertas.
