# RF27 — precheck de confirmación puntual: STOP histórico resuelto localmente

## Actualización autorizada — 2026-11-30

El usuario autorizó **solo** invalidación mínima del Host por ticket exacto+sello y un adaptador nuevo aislado. El bloqueo descrito abajo queda resuelto en código local con `ChatHost.invalidarTicket(ticket,sello)`, incluida la identidad del ticket ya confirmado para revocación puntual posterior. No se ratifica propiedad exclusiva del Host ni se modifica el lifecycle/reducer/Auth o los cierres globales.

Primero se añadieron y ejecutaron 10 pruebas NUEVAS del Host real; tras incorporar la operación pasaron 10/10, antes de implementar el adaptador. Entrega/verificaciones finales: **56/56 nuevas** (10 Host + 46 adaptador), typecheck y lint correctos. Informe: `RF27_CONFIRMACION_PUNTUAL.md`.

`ChatAccessConfirmation` usa GET proyecto y GET espacio existentes mediante `request` autenticado, sin TanStack ni permiso almacenado en caché. Exige IDs coherentes y `asistenteActivo === true`. No toma el flag del proyecto ni fabrica true. La opción `bearer` mencionada como posibilidad en el precheck **no se usa**: el comportamiento global401 normal del cliente permanece intacto, también ante HTTP tardío; no hay abort ni garantía de neutralizar sus efectos Auth. La protección puntual impide que callbacks propios invaliden/reabran otro ticket.

Los dos GET no son atómicos ni prueban vigencia permanente. La corrección backend sigue siendo local, no evidencia de despliegue/SQL real. El adaptador no se automonta ni se importa desde provider/App/navegación/preview; no activa preguntas, cuotas, endpoint o proveedor. RF27 sigue parcial. El texto siguiente se conserva como **historial del bloqueo anterior**, no como estado vigente de esta implementación.

## Resultado histórico previo a la autorización

No se implementó código: falta una operación pública fiable para invalidar **solo el ticket actual** sin modificar Host/Adapter, restricción expresa del encargo.

`ChatHost` conserva `ticket` privado. `confirmarAcceso(ticket,sello)` comprueba su identidad y rechaza éxitos tardíos correctamente. Sin embargo, `cerrarChat()` y `notificarRevocacion()` invalidan incondicionalmente el contexto que exista al invocarlas; no aceptan ticket. `getSnapshot()` no expone el ticket pendiente: mientras se comprueba acceso, `context` permanece null. El adaptador de lifecycle tampoco ofrece invalidación pública condicionada a ticket.

## Contraejemplo concreto

1. Un adaptador externo obtiene T1 de `host.abrirChat('A')` e inicia GET.
2. El consumidor del host cierra y vuelve a abrir A (T2), incluso bajo el mismo sello de sesión, y confirma T2.
3. Llega el fallo de T1. El sello sigue siendo actual. Un contador privado del adaptador externo no observa las llamadas directas al host.
4. Invocar `notificarRevocacion()`/`cerrarChat()` borraría la conversación nueva. Omitirlo deja sin invalidar el ticket si T1 todavía era actual. No hay señal pública que distinga ambos casos.

No se usan campos privados, casts, monkey-patching, permisos ficticios ni `confirmarAcceso` como sondeo: este último abriría el chat sin evidencia positiva.

## Alternativa que requiere decisión

Autorizar una operación mínima del Host de invalidación por identidad de ticket, o ratificar propiedad exclusiva del host por el nuevo adaptador con todas las aperturas/cierres/cambios/desmontaje canalizados por él. Esta exclusividad no existe en el host público montado y no se presupone ni se activa automáticamente. No se propone modificar Auth ni permisos backend.

## HTTP y límites conservados

- El cliente existente admite `request(...,{bearer})`: usa Bearer capturado sin disparar el handler global401. Esto permitiría fallar solo la comprobación, sin cerrar una sesión nueva; no hace falta cambiar Auth.
- La corrección backend local del detalle no se cuestiona: GET proyecto verifica membresía/no eliminado según la entrega registrada. Proyecto aporta `espacioId`; el flag debe obtenerse de GET espacio y ser estrictamente `true`, con IDs/shapes mínimos y objetos no-array válidos. No se fabricó ese flag.
- Dos GET secuenciales son dos lecturas no atómicas; no prueban vigencia permanente. Backend corregido local no equivale a desplegado ni a PostgreSQL real validado.
- No hay implementación, HTTP ejecutado, caché de acceso, integración UI, transporte de preguntas, proveedor, cuotas o navegación nuevos. RF27 sigue parcial.

## Verificación y archivos

Único archivo añadido en este bloque: este informe. Lectura de AGENTS raíz/frontend, DERCAS DOCX, adicendum, contrato, DECISIONES, ESTADO, fases, memorias263/260, Host, lifecycle, SessionController y cliente/tokenStorage. `docs/diseno/DESIGN.md` no existe; no se toman decisiones visuales.

Comandos de inspección: `Get-Content`, `Select-String`; lectura DOCX con `System.IO.Compression.ZipFile` tras cargar `System.IO.Compression.FileSystem`. Primer intento de lectura DOCX sin cargar el assembly falló; el segundo leyó correctamente sin escribir archivos.

Pruebas nuevas, suites anteriores, typecheck y lint: **no ejecutados**, STOP previo a código, no se atribuyen resultados históricos. Sin instalaciones, PG, despliegue, migraciones, Git ni modificaciones de orquestación/backend/AdminWeb/Host/Auth/Adapter/RF22/17C/módulo15/preview.
