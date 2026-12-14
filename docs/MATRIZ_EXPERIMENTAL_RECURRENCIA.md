# Matriz experimental — repetición móvil

Separada de la matriz normativa. **No añade RF ni certifica aceptación física.**

| Caso | Evidencia automatizada (dobles) | Límite |
|---|---|---|
| Alta sin configurar / No repetir | POST conserva payload anterior, sin zona ni enum nuevo | Compatibilidad de transporte simulada |
| Alta diaria/semanal/mensual | Elección no escribe; exige fecha; ISO con offset y zona IANA explícita | Sin reloj/dispositivo físico |
| Activación sin fecha/zona válida | Validación clara, sin defaults ni envío | Intl de Node/doble |
| Edición ordinaria activa | No reenvía fecha, regla, zona ni metadata; fixture febrero con ancla31 | No calcula marzo; calendario a cargo del servidor |
| Edición explícita de fecha | Sólo fecha nueva; elegir mismo valor omite PATCH | Reinicio de anclas real no ejercitado aquí |
| Cambiar regla / desactivar | Regla nueva usa zona dispositivo; No repetir sin zona | Semántica por ocurrencia |
| Quitar fecha activa | Bloqueo hasta No repetir; ambos campos juntos al guardar | Sin desactivación silenciosa |
| Subtareas y rápida | Sin control/campos adicionales, regresión de payloads y dos toques | Sin medición táctil física |
| Siguiente tarea | GET existente, nombre/enlace al detalle, hecha indica seguir enlace | Sin nueva navegación ni endpoint |
| Siguiente borrada/ajena | 404 honesto, sin datos cacheados ni falsa cancelación | API simulada |
| Escrituras rechazadas/inciertas | Borrador conservado; sin éxito/fallback; timeout bloquea reenvío | No acredita entrega HTTP real |
| Concurrencia local | Doble enviar bloqueado; estado y edición mutuamente bloqueados; sin POST de próxima | Atomicidad DB pertenece al backend |
| Sesión y contexto | Guardas previas conservadas, enlace viejo no navega tras sesión distinta, callbacks de escritura capturan origen | Lifecycle nativo pendiente |

## Ejecución

`node --test tests/experimental-recurrencia.test.cjs tests/rf12-rf13-rf09-movil.test.cjs tests/rf12-subtarea-form.test.cjs tests/fechas-movil.test.cjs tests/fecha-limite-nativa.test.cjs tests/rf12-etiquetas-tarea.test.cjs tests/rf12-responsables.test.cjs tests/rf13-mover-tarea.test.cjs tests/rf12-kanban-etiquetas.test.cjs tests/experimental-mi-dia.test.cjs tests/experimental-plantillas.test.cjs`

Requiere además `npm run typecheck`, `npx eslint src`, `git diff --check` y exportación local Expo Android. La exportación no es un binario nativo firmado ni despliegue.

Resultado del bloque: **190/190 pruebas aprobadas, cero omitidas** (25 nuevas de recurrencia y 165 regresiones). Typecheck, ESLint de `src` y exportación local Expo Android aprobados (un bundle Hermes). Dobles de hooks no simulan efectos, reconciliación React ni layout; la prueba del selector ejecuta su efecto de sincronización de forma explícita.

Pendiente: migración/despliegue backend, integración operativa, accesibilidad/layout y QA física Android/iOS, coherencia entre los tres clientes. No se ejecuta suite global ni se declaran solucionadas deudas independientes.
