# RF27 — confirmación puntual aislada de acceso

> Nota histórica posterior (2026-11-30): el límite global401 descrito abajo corresponde a esta entrega anterior. El bloque autorizado siguiente añade guarda de origen Auth en HTTP; ver `RF27_HTTP_ORIGEN_401.md`. No se borran resultados ni límites anteriores. Cerrar/reabrir chat bajo la MISMA sesión Auth sigue sin otorgar inmunidad frente a un401 global legítimo.

## Alcance y archivos (2026-11-30)

Entrega local autorizada Fase4/módulo18, avance **parcial** RF27:

1. `src/lib/ChatHost.ts`: nueva `invalidarTicket(ticket,sello)`. Guarda identidad exacta del ticket original (contexto congelado usuario/proyecto/generación/tokenVersion y serial propio), sello coincidente y sesión actual. Rechazo sin mutaciones ni sincronización del reducer. Conserva el ticket tras confirmar para revocar únicamente esa apertura ya activa. `cerrarChat`, `notificarRevocacion`, suscripción Auth y dispose global mantienen su comportamiento.
2. `src/lib/ChatAccessConfirmation.ts`: nuevo productor aislado de confirmación real puntual; no montaje/import productivo externo. `confirmar(ticket,sello)` recibe ticket ORIGINAL obtenido explícitamente de `abrirChat` y sello Auth; una sola comprobación por ticket. `revocar(ticket,sello)` es notificación explícita, no detector remoto. `dispose` cancela lógicamente y limpia solo tickets propios todavía actuales, no dispone el Host compartido.
3. `tests/rf27-confirmation-fixture.cjs`: soporte NUEVO con SessionController/ChatHost/lifecycle/reducer reales, dependencias de sesión en memoria y carga TS aislada.
4. `tests/rf27-ticket-invalidation.test.cjs`: 10 pruebas NUEVAS del Host.
5. `tests/rf27-access-confirmation.test.cjs`: 46 pruebas NUEVAS del adaptador; HTTP fake y casos con cliente HTTP real/fetch fake.
6. `docs/RF27_CONFIRMACION_PUNTUAL_PRECHECK.md`: bloqueo histórico preservado, resolución y límites actuales arriba.
7. Este informe nuevo.

Sin cambios Auth/SessionController, lifecycle/reducer, provider/App/navegación/preview, cliente HTTP, backend, RF22, 17C, módulo15, AdminWeb, contrato ratificado, diseño o ESTADO. Cambios previos conservados; no Git, staging, commit ni push.

## Comprobación y garantías

- Usa únicamente GET `/proyectos/:id` (§3) y GET `/espacios/:id` (§2) mediante `request` autenticado existente, método GET, sin TanStack ni caché de acceso. IDs codificados como segmento URI. No modifica permisos, rutas ni filtros backend.
- Validación mínima estricta: respuesta objeto no null/no array, `project.id === ticket.context.proyectoId`, `espacioId` string no vacío; segundo objeto con `id === espacioId` y `asistenteActivo === true`, sin coerción, defaults o flag inventado. No añade requisito admin/ProyectoMiembro ni exclusiones de archivado/Bandeja.
- Sello original copiado/congelado (no JWT); verifica `capturarSesion`/`esSesionActual`, usuario/generation/tokenVersion y contexto original antes de iniciar, tras cada espera y antes de confirmar. La identidad del ticket en Host evita ABA incluso mismo usuario/proyecto/sello tras close/reopen. No se usan campos privados, casts ni confirmarAcceso como sondeo.
- Historial/contexto permanecen ocultos antes de ambos éxitos válidos. Fallos 401/403/404 (incluido eliminado conforme backend local), red, JSON/shape inválidos y flag no true intentan **solo** invalidación exacta; no introducen errores HTTP, cuerpos, headers, credenciales o datos del proyecto en mensajes.
- Deadline lógico local de 15000 ms para toda la comprobación; no es una cuota ni garantía de plazo del core/proveedor/SQL. Timeout y dispose resuelven false; late success/error no reabre ni invalida T2 desde este adaptador. Se cancelan timers; se retienen solo bindings pendientes y la última confirmación propia, sin almacenar payloads/mensajes. No se promete cancelación del fetch ya iniciado ni revocación remota.
- Dos GET secuenciales son **lecturas no atómicas**: no acreditan snapshot conjunto, vigencia permanente, push de permisos ni actualización en tiempo real. Un cambio directo de proyecto/cierre del Host durante el primer GET puede no impedir el segundo GET ya planificado por el adaptador; la confirmación/invalidez final siempre queda condicionada al ticket original. No se presupone propiedad exclusiva del Host.

### Auth401: límite deliberadamente preservado

Se usa el cliente normal, **sin `bearer` especial y sin AbortSignal**. No se copia JWT en el adaptador ni se cambia/suprime/aborta el handler global401. Una respuesta401 con versión de credencial aún actual puede disparar el cierre Auth preexistente incluso después de timeout/close/reopen bajo la misma credencial. No se promete inmunidad de T2 frente a ese efecto global independiente; el aislamiento garantiza que **callbacks propios** de T1 no invaliden T2 mediante Host. Las pruebas con cliente real y fetch falso verifican que el handler continúa invocándose (espía sin modificar Auth real), no afirman ausencia de cierre global en producción. Las pruebas de purga por logout/cambio de usuario sí usan SessionController real.

## Orden y comandos ejecutados

Directorio: `Frontend-SamProject`. Solo herramientas **ya instaladas**, sin lifecycle npm ni instalación:

| Paso | Comando | Resultado |
|---|---|---|
| Tests Host escritos antes de la operación | `node --test tests/rf27-ticket-invalidation.test.cjs` | RED esperado: 1 pasa/9 fallan por método ausente |
| Operación mínima Host; antes de implementar adaptador | mismo comando | **10/10 PASS**, exit0 |
| Adaptador y primera matriz | `node --test tests/rf27-access-confirmation.test.cjs` | 45/45 PASS; luego ampliada con caso HTTP real adicional |
| Verificación final de solo las dos suites NUEVAS | `node --test tests/rf27-ticket-invalidation.test.cjs tests/rf27-access-confirmation.test.cjs` | **56/56 PASS**, exit0, 0 omitidas/canceladas |
| TypeScript final | `node node_modules/typescript/bin/tsc --noEmit` | exit0 |
| ESLint final | `node node_modules/eslint/bin/eslint.js .` | exit0, sin salida |

Hubo una ejecución intermedia combinada 55/55 antes de añadir el último caso. Repeticiones no se suman: **56 pruebas distintas finales = 10 Host + 46 adaptador**. No se ejecutaron suites anteriores 17/13/11, preview, backend o globales. Lint/typecheck no equivalen a ejecución de pruebas globales.

Cobertura nueva: invalidación pendiente y activa, ticket clonado/sello ajeno, generación/tokenVersion, T1/T2 fuera de orden y close/reopen mismo contexto, A-B-A, success/error/timeout/revocación tardíos, revocación actual y dispose después de éxito, logout/relogin/cambio de usuario/proyecto y desmontajes durante ambos GET, errores por cada recurso, shapes y flag estricto, JSON/red mediante cliente real con fetch fake, no caché positiva ni automontaje. Timers deterministas simulados; no espera real de 15 s. HTTP solo falso, no servidor ni red real.

## Estado, límites y pendientes

- Lectura de AGENTS raíz/móvil, DERCAS DOCX, adicendum, contrato relevante, DECISIONES/ESTADO/fases, precheck y memorias263/260/273. DESIGN.md no existe; no decisiones visuales, componentes o estilos y no se requiere frontend-design en esta tarea exclusivamente lógica. Diseño e identidad existentes intactos.
- RF27 **no completo**: no historial visible productivo, pantalla, preview nuevo, transporte de preguntas, cálculo/consulta de cuota, IA o proveedor. No transferencia de conversación, persistencia o logs nuevos. No se simula respuesta IA ni se incorpora fallback ficticio: el estado de indisponibilidad/proveedor OFF de backend permanece ajeno e intacto.
- No SQL/PG, migración, despliegue, instalación, builds/APK ni pruebas de dispositivo. La corrección GET proyecto no-eliminado es backend **local**, no garantía de despliegue o acreditación PostgreSQL real; requiere validación separada. Tampoco se acredita coherencia integral móvil/IA/AdminWeb.
- Sin Git ni diff-check Git por instrucción. Comparación SHA256 antes/después de AuthContext, ProfileWriteCoordinator, resetOperation, SessionController, ChatLifecycleAdapter, ChatSessionReducer, ChatHostContext, App y cliente HTTP: idénticos. Sin tocar documentos de orquestación; el orquestador decide actualización de ESTADO y próximos bloques. Detenido tras entrega acotada.
