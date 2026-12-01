# RF27 — Host montado real, sin interfaz ni transporte

## Archivos de esta entrega

- Modificados: `App.tsx`, `src/auth/AuthContext.tsx`.
- Nuevos: `src/lib/ChatHost.ts`, `src/lib/ChatHostContext.tsx`, `tests/rf27-chat-host.test.cjs`, este informe.
- `SessionController`, reducer y adaptador anteriores permanecen intactos. No se modificó navegación, backend, RF22, 17C, módulo15, AdminWeb ni documentos de orquestación/diseño.

## Integración efectiva

`AuthContext` expone exclusivamente `subscribeSesion: controller.subscribe` con el tipo del método original. No expone el controlador, credenciales ni nuevos mutadores; login/logout/revalidación y reglas de sesión no cambian. La señal es adecuada: `cleanup` incrementa generation y notifica `hide('borrando')` antes de esperar almacenamiento/remoto. El listener del host ejecuta `adapter.sincronizar()` inmediatamente, purgando historial/pending sin esperar render ni llamar `getSnapshot` desde un consumidor. Una revalidación también invalida conservadoramente por generation según las reglas existentes.

`App` monta `ChatHostProvider` dentro del AuthProvider real y alrededor de sus hijos anteriores; no modifica AppNavigator ni interpreta foco/rutas. El provider usa un store local con `useSyncExternalStore`: construcción del store sin suscripción Auth durante render; el efecto monta una instancia nueva de ChatHost y su único listener Auth. Cleanup desuscribe y terminaliza la instancia. Setup-cleanup-setup crea otra instancia y no reactiva la anterior. `useChatHost()` retorna null antes del montaje; no hay host global alternativo. El contexto expone las acciones explícitas del host, no se añadió ningún productor UI de eventos.

No se tocaron APIs Expo/RN: solo composición React/TypeScript; Expo instalado SDK58 se leyó en package.json. No migración de navegación ni diseño visual, por lo que no se aplicó frontend-design ni se añadieron componentes visuales. DESIGN.md no existe.

## Voluntad de apertura versus autorización

1. `abrirChat(proyectoId)` es un evento voluntario explícito local, no foco de proyecto. Invalida cualquier conversación anterior y obtiene del adaptador un ticket nuevo ligado al sello autenticado actual/proyecto. Sin autenticación o proyecto no vacío no hay ticket. **No llama `autorizar`, no acredita permisos y no abre el reducer autorizado.** El chat queda esperando confirmación, sin mensajes/consultas habilitados.
2. `confirmarAcceso(ticket, sello)` conserva el flujo futuro explícito del adaptador: únicamente debe invocarlo un productor que haya comprobado acceso actual al proyecto y asistente habilitado. En esta entrega NO existe ese productor ni se usa una confirmación falsa productiva. Solo las pruebas simulan esa entrada para verificar cleanup de mensajes y operaciones. Los argumentos/ticket no son prueba criptográfica ni autorización backend: es un protocolo interno de confianza que una integración futura deberá satisfacer realmente antes de usarlo.
3. `cerrarChat()` invalida tanto conversación como autorización/ticket. Una confirmación tardía no puede reabrir tras cierre; reabrir exige voluntad y confirmación nuevas. No se modifica la semántica de `ChatLifecycleAdapter.cerrar`.
4. `notificarRevocacion()` limpia por notificación explícita real del futuro consumidor. No hay vigilancia remota inventada ni endpoint de permisos. El productor futuro de apertura debe conservar su cierre explícito y entregar todo cambio de proyecto/contexto y revocación conocida; navegar/foco hoy no genera estos eventos.

La integración de montaje/Auth es REAL. La apertura autorizada completa sigue SIN productor y SIN UI/HTTP: no se presenta un ticket local como acceso servidor. El endpoint del asistente/proveedor permanece OFF; el host no calcula métricas, cuota ni permisos.

## Aislamiento y memoria

Se reutilizan tokens sesión/operación y ticket del adaptador/reducer; no se recrea reducer al cerrar. `abrirChat` A-B-A invalida tickets/operaciones previos; Auth u-v-u cambia el sello real. Un WeakSet registra comandos emitidos por ESTA instancia para impedir colisión entre contadores de montajes diferentes. No duplica estado Auth ni las reglas de una operación pendiente/50 mensajes. El WeakSet no retiene fuertemente comandos.

Cerrar, logout/cambio de sello, proyecto explícito, revocación notificada y unmount limpian memoria activa. Dispose es idempotente; callbacks viejos se rechazan incluso tras remount. Snapshots/mensajes conservan inmutabilidad del núcleo. No persistencia, restauración, caché TanStack, almacenamiento nativo, logs, red ni reintentos. Limpiar significa retirar referencias activas, no borrar físicamente heap ni snapshots que un consumidor anterior haya retenido. Revocación no notificada/offline no se detecta mágicamente; se requiere autorización backend actual antes de futuras consultas y notificación de pérdidas conocidas.

## Validación ejecutada

Desde `Frontend-SamProject`, sin installs, PG, migraciones, Git ni scripts de tests globales:

```powershell
node --test tests/rf27-chat-host.test.cjs; if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }; node node_modules/typescript/bin/tsc --noEmit; if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }; node node_modules/eslint/bin/eslint.js .
```

Resultado final: **11/11 nuevas pruebas**, 0 fallos/omitidas, 0 suites (tests de nivel superior); typecheck exit0; lint exit0 sin diagnósticos. Primera ejecución: 11/11 y typecheck correctos, lint rechazó setState directo en efecto; se sustituyó por store React externo de montaje sin deshabilitar reglas y se repitió únicamente el mismo comando acotado, exitoso.

Casos: inactividad/apertura sin permiso falso, cierre y autorización tardía, logout síncrono sin lectura/render, identidad u-v-u, proyecto A-B-A, revocación notificada, unmount/remount/listener único/callback entre instancias, revalidación real, inmutabilidad/no restauración, cableado Auth/root y ejecución setup-cleanup-setup del provider.

Se ejecuta **SessionController real** con dependencias sintéticas en memoria; se cargan adapter/reducer originales como dependencias sin ejecutar las suites previas de17/13 tests. El loader VM solo admite imports locales TS y no ofrece fetch/storage/console. El test del provider ejecuta su código con hooks/JSX simulados: verifica protocolo de montaje y número de listeners, **no** es renderer React real ni prueba de dispositivo/StrictMode nativo. Cableado root se comprueba por código; no arranque Expo, build, HTTP ni permisos backend reales.

## Estado RF y pendientes

RF27 parcial: ciclo de vida montado y limpieza Auth reales, núcleo reutilizado; historial visible todavía no existe. RF24/25/26, coherencia integral, cuota17C/SQL, privacidad/proveedor/activación no se declaran completos. Faltan productor real de confirmación de acceso, eventos desde futura UI y presentación accesible/historial. No se introdujeron endpoints ni cambios de contrato; identidad visual permanece intacta al no alterar UI.
## STOP: confirmación real bloqueada por eliminación lógica

Inspección acreditada: no se implementó el adaptador de confirmación real de acceso. Combinar `GET /proyectos/:id` con `GET /espacios/:id` permite consultar existencia visible y `asistenteActivo`, pero no equivale a comprobar la elegibilidad que exige el asistente.

- `Backend-SamProject/src/infraestructura/repositorios/prisma-proyecto.repository.ts:69–74`: busca por `id` sin filtro `eliminadoEn: null`.
- `Backend-SamProject/src/aplicacion/proyectos/proyectos.service.ts:42–56,195–209`: no rechaza la eliminación lógica ni expone `eliminadoEn` en la respuesta pública. El cliente no dispone de una señal fiable para fallar cerrado ante ese caso.
- `Backend-SamProject/src/infraestructura/repositorios/prisma-acceso-resumen-proyecto.ts:11–15`: la lectura de acceso del asistente sí exige `eliminadoEn: null`.
- `Backend-SamProject/prisma/schema.prisma:190–191` y `Backend-SamProject/prisma/migrations/20261117232918_init/migration.sql:79`: admiten valores de eliminación lógica. El borrado físico de la ruta inspeccionada (`prisma-proyecto.repository.ts:200`) no demuestra su imposibilidad global.
- `Frontend-SamProject/src/api/proyectos.ts`, `src/api/espacios.ts` y `src/api/types.ts`: existen wrappers para ambos GET; el modelo público de proyecto no incluye la señal de eliminación lógica.
- `Frontend-SamProject/src/lib/ChatHost.ts:32–37`: la entrada de confirmación permanece sin productor real.

Un proyecto con `eliminadoEn != null` podría superar ambos GET y ser confirmado aunque el asistente lo rechace. La diferencia es de elegibilidad, no solo de atomicidad ni una limitación que pueda ignorarse por tratarse de UI.

**Pendiente:** autorización específica de backend para resolver esta incompatibilidad antes de implementar la confirmación móvil. No se presupone ni autoriza una solución, cambio de contrato, endpoint, Auth o permisos. Sin implementación ni pruebas en esta inspección; Host y preview permanecen intactos.
