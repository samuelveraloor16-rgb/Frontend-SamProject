# RF27 — carrera global401 ligada al origen Auth

## Alcance (2026-11-30)

Corrección puntual autorizada Fase4/módulo18. **Seguridad puntual local, no conexión productiva ni RF27 completo.** No cambia permisos, contrato REST, UI, rutas, backend, RF22, 17C o módulo15. Sin montaje automático del adaptador ni envío de preguntas.

Archivos de esta entrega:

- `src/auth/SessionController.ts`: añade únicamente `capturarOrigenHttp`, una captura opaca de `generation` y `tokenVersion` existentes. Devuelve una comprobación síncrona; no lee JWT, usuario ni almacenamiento seguro. No modifica contadores, transiciones, `unauthorized`, login/logout, resets o revalidación. Sigue funcionando durante el GET de perfil con estado `cargando`, cuando `capturarSesion()` necesariamente devuelve null.
- `src/api/client.ts`: captura por request de sesión global la identidad del registro Auth y su guarda generacional. Antes del handler401 comprueba sin await registro original, generation y tokenVersion. Un401 antiguo sigue rechazando con401 genérico, pero no invoca el handler actual. Un401 vigente llama al MISMO `controller.unauthorized`; no lee el cuerpo401. Los éxitos obsoletos se rechazan con `ApiRequestError(0, 'SessionChanged', mensaje español)` antes de devolver204/datos o emitir headers tardíos, y otra vez tras esperar el cuerpo. No cambia normalización de otros errores ni añade retries.
- `src/auth/AuthContext.tsx`: una línea de wiring pasa `controller.capturarOrigenHttp` al registro ya existente; cleanup conserva `setUnauthorizedHandler(null)`. Cada registro tiene identidad propia, por lo que un request del Provider anterior no adopta otro controller aunque coincidan sus contadores.
- `tests/rf27-http-origin-race.test.cjs`: única suite NUEVA, con fixture propio y reutilización solo del loader/deferred anterior. Cliente HTTP, SessionController, tokenStorage, ChatHost, lifecycle, reducer y ChatAccessConfirmation reales. Fetch y SecureStore simulados, timers lógicos; sin servidor real. No usa un espía del handler como prueba de cierre: cablea `session.unauthorized` real y comprueba estado, versión, credencial y purga del Host.
- `docs/RF27_CONFIRMACION_PUNTUAL.md`: solo nota histórica con enlace, sin borrar el informe anterior.
- Este informe nuevo.

La opción preexistente `bearer` explícito permanece fuera de la sesión global (p. ej. logout con credencial inmutable), igual que antes: no consulta ni invalida Auth global ni se le aplica el nuevo descarte de éxitos de sesión. `auth:false` también mantiene semántica. El alcance protegido es el cliente autenticado **de sesión global**, incluido el adaptador de confirmación que usa request normal, sin bearer especial. El registro sin segundo argumento se conserva por compatibilidad; la garantía generacional exige el wiring Auth real nuevo, no un handler espía registrado sin guarda.

## Qué se acredita y qué NO

- T1 inicia HTTP; termina su sesión Auth; T2 inicia sesión: un401 antiguo no cierra T2. Se cubren otra cuenta, misma cuenta/JWT nuevo y mismo JWT. La prueba adicional mantiene iguales usuario, JWT **y tokenVersion** del doble: solo la generation existente distingue los logins; evita acreditar seguridad solo por el contador de credencial. En producción tokenStorage real sigue incrementando versión en cada save/clear; no se resetea ni cambia ese mecanismo.
- Confirmaciones antiguas no autorizan acceso ni disparan el segundo GET tras invalidar su Auth. Se comprueba la carrera también en el segundo GET, respuesta200/401, nuevo adaptador y nuevo wiring/contexto. Errores/cuerpos/headers no entran en historial ni logs. ChatAccessConfirmation y Host no precisaron cambios.
- **Sesión Auth ≠ apertura de chat**. Si T1 y T2 son aperturas del chat con la MISMA Auth, cerrar/reabrir, timeout o dispose del adaptador no invalidan esa Auth. Un401 de T1 aún vigente debe cerrar globalmente esa sesión y purgar T2; hay prueba explícita. Prometer simultáneamente inmunidad de T2 en ese caso y preservar el cierre global401 sería contradictorio. Solo los callbacks scoped del adaptador siguen sin invalidar directamente otro ticket.
- Ninguna guarda revierte efectos de un servidor ni callbacks de headers que ya ocurrieron mientras el origen era vigente. Se impide emitir headers que llegan después de invalidar; si la invalidación ocurre esperando el cuerpo, no se devuelven sus datos. No aborta fetch automáticamente ni altera la política de escrituras inciertas.
- Dos GET de acceso siguen no atómicos, no garantizan vigencia permanente ni revocación remota. No autoriza endpoint IA, cuota móvil, persistencia de conversación, proveedor o estimaciones. Sin credenciales nuevas ni logs/persistencia de sellos o tokens.

## Validaciones locales

Directorio `Frontend-SamProject`, herramientas instaladas, sin npm lifecycle/instalaciones:

| Comando | Resultado final |
|---|---|
| `node --test tests/rf27-http-origin-race.test.cjs` | 30/30 pruebas NUEVAS, exit0 |
| `node node_modules/typescript/bin/tsc --noEmit` | exit0 |
| `node node_modules/eslint/bin/eslint.js .` | exit0, sin salida |

No sumar ejecuciones intermedias: primero20/23 y después29/30; fallos del arnés corregidos en la suite nueva (caché de módulos VM con separadores Windows distintos duplicaba tokenStorage; Error de otro realm impedía reconocer AbortError). Luego corrida final30/30. Sin cambios productivos para acomodar esos fallos del arnés. No se repiten las56 anteriores, ni17/13/11, preview, backend o suites globales.

Cobertura adicional:401 actuales/concurrentes, logout manual, respuesta204 y cuerpo tardío,401 sin cuerpo, tokenVersion cambiada sin generation nueva, revalidación401 con sello de UI null, revalidación503 conserva credencial, errores403/404/408/429/500/red/abort y401 públicos/bearer explícito. La comprobación de línea AuthContext es estática; el cableado funcional se ejercita directamente contra controller real, no con montaje React/native.

## Límites y detención

Lecturas: AGENTS raíz/móvil, DERCAS DOCX, adicendum, contrato, DECISIONES/ESTADO/fases, último informe y memorias260/263/273/274. DESIGN.md no existe; tarea exclusivamente lógica, sin decisiones visuales ni cambios de diseño (skill visual no requerida). Identidad institucional y contrato preservados.

No PostgreSQL, migraciones, SQL/concurrencia real, red real, dispositivos, render, deploy, build, instalaciones o Git. No se tocaron documentos de orquestación/diseño. La corrección de filtro backend anterior sigue local y su despliegue no se acredita aquí. RF27 continúa parcial y el adaptador NO se automonta. Orquestador debe revisar y actualizar ESTADO por separado. Detenido tras esta entrega acotada.
