# Matriz experimental — Captura rápida

Separada de la matriz RF. No incorpora requisitos originales ni acredita cierre
RF. Reutiliza el POST publicado; no hay endpoint ni migración nuevos.

| Área experimental | Implementación / evidencia | Estado |
|---|---|---|
| Acceso y presentación | Entradas en Inicio y Mi día, vista previa editable, destino explícito, RF-13 intacta | Fuente implementada; JSX simulado |
| Reglas de texto | Título depurado, prioridad solo explícita, fechas relativas y explícitas, ambigüedad avisada | Reglas puras reales |
| Fechas y DST | Fin de día por inicio del día siguiente − 1 ms, 23/25 h, este del meridiano | Intl real, casos fijos |
| Zona horaria | IANA acreditable obligatoria; abreviatura/offset/sin Intl bloquean el envío | Intl real y simulado |
| Cuerpo del POST | Título, prioridad opcional (`MEDIA` omitida), `fechaLimite` exacta, sin responsable | Reglas puras |
| Destino | Espacio → proyecto, sin archivados, respuesta tardía de otro espacio descartada | Hooks simulados |
| Guardas de envío | Doble toque sincrónico, resultado incierto sin reintento, 403/404 retiran destino | Reglas puras + fuente |
| Backend/API operativa | No se modificó ni desplegó; no contacto con datos reales | Pendiente integración autorizada |
| Android/iOS y accesibilidad física | No ejecutados | Pendiente QA general |

## Validación de fuente

Comando focal: `node --test tests/experimental-captura-rapida.test.cjs tests/experimental-mi-dia.test.cjs tests/rf12-rf13-rf09-movil.test.cjs tests/fechas-movil.test.cjs`.
Resultados: **PASS** (detalle en el informe de la tarea). Reglas y payload con
módulos reales; selector con hooks/JSX simulados; Intl real. No UI nativa ni
HTTP/PostgreSQL operativo.

`npm run typecheck`, `node node_modules/eslint/bin/eslint.js src` y
`git diff --check`: **PASS**. No nueva dependencia, migración ni endpoint inventado.
