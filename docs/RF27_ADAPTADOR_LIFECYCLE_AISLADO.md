# RF27 / módulo18 — adaptación explícita aislada

## Alcance y archivos

Únicamente tres archivos nuevos:
- `src/lib/ChatLifecycleAdapter.ts`
- `tests/rf27-chat-lifecycle.test.cjs`
- `docs/RF27_ADAPTADOR_LIFECYCLE_AISLADO.md`

Compatible con DERCAS RF27, §6.4, adicendum v1.2 y ratificación limitada RF27 del contrato. No modifica reducer ni sus 17 pruebas, Auth, pantallas, navegación, backend, RF22, 17C, módulo15, AdminWeb o documentación de orquestación. RF27 sigue parcial, sin interfaz visible ni conexión HTTP.

## Reutilización real y límites de composición

- `SessionController.ts` ofrece `capturarSesion` y `esSesionActual` (líneas239–245). El adaptador depende de ese `Pick<SessionController,...>` y del `SelloSesion` existente por importaciones solo de tipos. Copia únicamente usuarioId/generation/tokenVersion y proyectoId. No recibe JWT ni cambia autenticación.
- La suite instancia y ejecuta **SessionController real**, con almacenamiento/API dobles en memoria: bootstrap, login, logout, revalidación y cambio de usuario. Carga el reducer original como dependencia, sin ejecutar su suite anterior.
- AuthContext expone ambos métodos pero no su controlador ni `subscribe`. SessionController dispone de suscripción síncrona, pero no hay bus equivalente de selección de proyecto y no se necesita añadir listeners. Se eligió entrada explícita, **sin subscription/conexión/dispose de listeners**. `dispose` solo cierra permanentemente el adaptador.
- ProyectoScreen obtiene `proyectoId` de `route.params`; AppNavigator registra Proyecto y se remonta según generation. **No se importó ni conectó el adaptador allí**. No hay selección global inventada, ruta nueva, hook, AppState, API Expo/RN nueva ni decisiones visuales; no procede skill de diseño ni documentación de API nativa para este bloque plain TS. No existe DESIGN.md en el árbol revisado.

## Protocolo del host futuro (no implementado)

1. Crear una instancia con los métodos existentes, sin montarla globalmente. Conservar esa instancia mientras puedan llegar sus callbacks; nunca reenviar comandos entre instancias.
2. Antes de esperar una comprobación autorizada nueva, llamar `seleccionarProyecto(proyectoId)` con selección real. Esto limpia pending/historial y emite ticket ligado a usuario/proyecto/sello y serial local.
3. Tras verificar acceso actual y asistente habilitado mediante mecanismos autorizados futuros, llamar `autorizar(ticket, selloCapturado)`; solo acepta el ticket original aún vigente y sello actual. Ni ruta ni sello son autorización servidor. No basta una copia antigua en caché. Esta entrega no consulta ni certifica permisos.
4. `abrir()` inicia sesión nueva; `preguntar()` delega al reducer y solo devuelve comando, no lo ejecuta. El eventual transporte deberá usar únicamente payload `{pregunta}`. Sin envío de historial/contexto/identidad en body.
5. Entregar resultado/error a la misma instancia con el comando original. Antes de cada entrada o lectura se comprueba vigencia del sello real; cambios lo purgan antes de aceptar callbacks. Cambios rápidos de proyecto deben notificarse incluso si el usuario vuelve a A antes del resultado de A anterior.
6. Notificar `cerrar`, `logout`, `seleccionarProyecto`, `accesoInvalidado` y `sincronizar` en los momentos pertinentes antes de procesar otros eventos. No hay escucha en segundo plano: una instancia inactiva no limpia espontáneamente al cambiar Auth. `getSnapshot` sincroniza antes de entregar datos.
7. `cerrar` elimina historial/pending pero conserva contexto autorizado para reapertura explícita. Logout/revocación/cambio de sello o proyecto retiran autorización y tickets. Reabrir tras revocación exige selección y autorización **nuevas explícitas**; abrir por sí solo nunca rehabilita. Resultados de autorización fuera de orden se rechazan por identidad del ticket, incluso A-B-A.
8. `dispose` purga y es terminal e idempotente: ninguna apertura, autorización o callback posterior surte efecto.

Los seriales del reducer se conservan al cerrar/invalidate/dispose; no se llama otra vez initialChatState en la misma instancia. Tokens sesión/operación impiden ABA y reapertura. El adaptador no reimplementa máximo1pending ni máximo50mensajes: son exclusivamente reglas del núcleo. No implementa cancelación real de I/O ni garantiza revocación remota/offline; el host debe notificar pérdida de acceso que conozca. La comprobación local no sustituye la autorización vigente backend.

## Verificación ejecutada

Desde `Frontend-SamProject`, herramientas ya instaladas, comando PowerShell exacto:

```powershell
node --test tests/rf27-chat-lifecycle.test.cjs; if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }; node node_modules/typescript/bin/tsc --noEmit; if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }; node node_modules/eslint/bin/eslint.js .
```

Resultado conjunto exit0: **13/13 pruebas nuevas**, 0 fallos/omitidas; Node informa 0 suites (13 tests de nivel superior, un archivo focal). Typecheck exit0; lint exit0, sin diagnósticos. No se ejecutaron las17 pruebas anteriores ni suites globales. Casos nuevos: A-B-A/autorización fuera de orden, logout real pendiente y explícito, cierre/reapertura, cambio usuario/proyecto/generation/tokenVersion, revocación, mismatch, resultados fuera de orden, máximo pendiente delegado, dispose y ausencia de listeners/mutadores Auth. VM permite solo importación del reducer y módulos técnicos de test; sin red/storage nativo/reloj/logs de conversación.

## Pendientes y exclusiones

No UI/botón/pantalla/historial visible, transporte, endpoint habilitado, proveedor, cuota cliente, persistencia/AsyncStorage, restauración, logs sensibles ni cálculo de métricas. Sin PG, migraciones, instalaciones ni operaciones Git. No se promete coherencia integral entre clientes ni RF27 completo. Integración host, tratamiento de errores HTTP y presentación accesible requieren bloques autorizados posteriores; gates de 17C/proveedor/activación y estimaciones OFF permanecen intactos. Identidad visual y contrato API se respetan sin cambios visuales ni endpoints nuevos.
