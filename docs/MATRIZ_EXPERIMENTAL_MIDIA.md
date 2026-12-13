# Matriz experimental — Mi día

Separada de la matriz RF. No incorpora requisitos originales ni acredita cierre
RF. Backend publicado no equivale a endpoint disponible en el runtime operativo.

| Área experimental | Implementación / evidencia | Estado |
|---|---|---|
| Acceso y presentación | Tercera pestaña, selector, todos los campos y detalle existente por ID | Fuente implementada; JSX simulado |
| GET y paginación | Serializer cerrado, JWT del cliente existente, páginas servidor de 20, total literal | Fetch simulado/controller con dobles |
| Zona y fechas | IANA real sin fallback, Intl con zona aplicada, Sin fecha, sin horizonte | Intl real, lifecycle simulado |
| Aislamiento | Sello usuario/generación/tokenVersion, zona/activación nueva, revisión por grupo/página, limpieza/cancelación | Dobles fuera de orden/logout/blur/foreground |
| Errores | Loading/error/reintento, 400/401/403/404/429/500/red, sin vacío falso | Pruebas focales |
| Runtime anterior | 404 informa indisponibilidad; sin reintentos masivos | Prueba con error simulado, sin despliegue |
| Backend/API operativa | No se modificó ni desplegó; no contacto con datos reales | Pendiente integración autorizada |
| Android/iOS y accesibilidad física | No ejecutados | Pendiente QA general |

## Validación de fuente

Comando focal: `node --test tests/experimental-mi-dia.test.cjs tests/rf19-notificaciones.test.cjs tests/notificaciones-badge.test.cjs tests/rf12-rf13-rf09-movil.test.cjs`.
Resultados: **125/125 PASS**, cero fallos/omitidos: 23 pruebas del experimento y
102 regresiones focales. Transporte y hooks/JSX simulados; Intl real y cliente
HTTP real con fetch sustituido. No UI nativa ni HTTP/PostgreSQL operativo.

`npm run typecheck`, `node node_modules/eslint/bin/eslint.js src` y
`git diff --check`: **PASS**. No nueva dependencia, migración ni endpoint inventado.
