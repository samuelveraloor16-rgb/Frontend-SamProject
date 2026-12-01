# B1 frontend — Cliente del asistente preparado, sin activación

## Alcance y contexto vigente

Solo `Frontend-SamProject`. Lectura de AGENTS raíz/local, DERCAS v1.1, adicendum v1.2, memorias Engram13/15, fases/estado, contrato §0/§19 y fuentes backend17B2 (DTO, controller, errores y transporte). No existe `docs/diseno/DESIGN.md` en raíz ni DESIGN.md móvil; no se cambia UI ni se toman decisiones visuales.

Correcciones expresas a la revisión histórica: RF27 **ya tiene Host real, historial de sesión VOLÁTIL y ChatScreen**; no es un stub ni exige persistencia durable. Escritura/envío siguen deshabilitados. Ruta **ya ratificada** POST `/api/v1/proyectos/:id/asistente/consultas`; cuota **ya ratificada**20 por usuario/díaUTC compartida entre proyectos. P6 **ya existe aislada en backend**, sin integración ni estimaciones reales habilitadas. No se reabren decisiones.

## Archivos entregados

| Archivo | Cambio |
|---|---|
| `src/api/asistente.ts` | Nuevo cliente explícito `consultarAsistente`, tipos de consulta/respuesta y errores seguros. Sin importación desde UI/Host. |
| `src/api/client.ts` | Únicamente metadato opcional `ApiRequestError.retryAfterSeconds` y lectura estricta de Retry-After para429. No se modifica handler global401, captura de origen, Auth ni lifecycle. |
| `tests/asistente-b1.test.cjs` | Nueva suite focal; fetch en memoria, sin llamadas reales. Carga cliente/wrapper reales con token/config/origen Auth simulados. No importa suites RF27 ni monta Host. |
| `docs/ASISTENTE_B1_CLIENTE_AISLADO.md` | Este informe técnico. |

## Wire y errores

Reutiliza `request()` existente, Bearer global y base `/api/v1` una sola vez. ID opaco codificado como segmento, sin imponer UUID ni trim del ID. JSON enviado exactamente `{pregunta}`: no copia propiedades extras del argumento, historial, identidad, contexto ni configuración. Pregunta preservada literalmente; validación local no vacía/solo blancos y máximo2000 unidades UTF16, sin truncamiento. Backend sigue siendo autoridad de validación/permisos/cuota.

Éxito de frontera **HTTP200**, bare exacto `{respuesta:string}`. Cliente comprueba objeto con única propiedad y texto no vacío, copia solo esa respuesta literal; no interpreta HTML/instrucciones ni calcula métricas. Usa comportamiento2xx del HTTP compartido, no añade un interceptor ni un verificador independiente del status de éxito. `Cache-Control:no-store` de solicitud no sustituye la obligación backend `private,no-store` en éxitos/fallos.

### Estados HTTP reales según §19 /17B2

| HTTP | Mensaje/envelope del servidor | Tratamiento del cliente |
|---|---|---|
| 200 | `{respuesta}` texto plano renderizado backend | Retorno literal validado, sin extras. |
| 400 | `Argumentos no válidos` (`Bad Request`); frontera DTO/body/query usa `message:["Argumentos no válidos"]` | Error `validacion`, mensaje fijo seguro. No cambia VALIDACION posterior17A a503. |
| 401 | `Autenticación requerida` / `Unauthorized`, normalización local de esta ruta | `no_autenticado`; request existente invalida solo origen Auth vigente. |
| 403 | `Asistente desactivado` / `Forbidden`, solo tras visibilidad | `desactivado`, sin inferir identidades. |
| 404 | `Recurso no encontrado` / `Not Found`, inexistente/ajeno/eliminado indistinguibles | Un único `no_encontrado`, sin ecos ni distinción de existencia. |
| 429 cuota | `Límite de consultas del asistente alcanzado` / `Too Many Requests`, Retry-After segundos hasta próxima ventanaUTC | `limite` y segundos válidos; no calcula saldo, consumo ni reinicio. |
| 429 Throttler | Mensaje heredado `ThrottlerException: Too Many Requests`, `error:ThrottlerException` real en17B2; Retry-After de librería. Puede preceder JWT/DTO y no consume cuota diaria | Mismo `limite`; no identifica cuota por strings ni confunde todo429 con cuota diaria. |
| 500 controlado | `No se pudo completar la solicitud` / `Internal Server Error` | `interno`, mensaje fijo sin causa. |
| 500 no controlado global | `Error interno del servidor`, filtro global preservado | También `interno` seguro; no propaga contenido del envelope. |
| 503 | `Servicio no disponible` / `Service Unavailable`: proveedor OFF/caído, timeout/dependencia/cuota no acreditable, etc. | `no_disponible` seguro, sin eco/payload/stack proveedor ni retry. Un429 del proveedor debe llegar como503, no como cuota de usuario. |

Errores del cliente no son nuevos códigos backend: red/status0, sesión Auth cambiada/status0, AbortError recreado genérico y respuesta inesperada/status502 local (convención ya existente en HTTP para JSON inválido). No se atribuyen502/504 al contrato del asistente ni se inventan respuestas IA. Resultado16F legítimamente indisponible sigue siendo texto de éxito, no503.

Retry-After acepta exclusivamente delta-seconds decimal no negativo y entero seguro; ausente/inválido/fecha HTTP devuelve `null`, sin usar reloj cliente ni almacenar header crudo. Sin temporizadores, contador ni reenvío.

## Seguridad y sesión

Wrapper sobre **fetch**, no Axios: no retiene `AxiosError`, config, body, headers, respuesta cruda ni causas sensibles en el error público. Los errores HTTP se reconstruyen con campos/mensajes fijos y solo segundos validados; red/cancelación también se sanitizan. No hay logs, persistencia, caché propia, transcript, claves ni SDK. La pregunta y respuesta válidas solo existen durante llamada/retorno; esto no promete borrado físico del heap. El HTTP compartido puede construir su error transitorio de backend; el wrapper no lo conserva ni lo enlaza como `cause`.

No se modifica interceptor/handler global401 ni se añade logout desde el wrapper. Usa exclusivamente origen capturado de `request`:401 vigente invalida según reglas ratificadas, antes de leer body;401 tardío de otro tokenVersion/generation/registro de handler **no fuerza logout de sesión nueva**. Éxito de origen Auth obsoleto tampoco se devuelve. Las pruebas focales verifican cliente real con origen/handler simulados, no acreditan un nuevo montaje Auth nativo ni repiten RF27. Reabrir chat por sí solo no crea sesión Auth: un401 legítimo de la misma Auth aún vigente conserva invalidación global.

**Sin reintentos automáticos**, ni en429/503, cancelación, red o respuesta perdida. Cada POST **readmitido con reserva durable confirmada** consume otra unidad, incluso si después falla; no cada rechazo previo consume. No hay replay/idempotencia, deduplicación, reembolso ni cálculo de cuota en móvil. Retry-After solo es metadato, no autorización ni scheduler de reintento.

## Ausencia de wiring: lectura focal

- `src/screens/ChatScreen.tsx`: imports sin cliente asistente; continúa confirmación de acceso y lectura de proyecto existentes. Presenta mensajes del Host y `ChatDisabledComposer` (línea113); no acción de consulta/envío nueva.
- `src/lib/ChatHost.ts` y `ChatHostContext.tsx`: sin importación/call a asistente. Comandos y lifecycle anteriores intactos.
- `src/components/ChatDisabledComposer.tsx`: `editable={false}`, Pressable `disabled`, sin `onPress`/`onSubmitEditing` ni callbacks de transporte.
- Búsqueda focal en `src` de `consultarAsistente|api/asistente|from ['"].*/asistente['"]`: **una coincidencia**, únicamente declaración de función en `src/api/asistente.ts`. Suite nueva añade evidencia estática de importaciones ausentes/compositor inactivo. No es acreditación de ejecución/render nativo.

## Verificación ejecutada

Desde `Frontend-SamProject`, sin lifecycle npm, installs ni red:

```text
node --test tests/asistente-b1.test.cjs
58/58 PASS, 0 fail, exit0 (una ejecución)

node node_modules/typescript/bin/tsc --noEmit
exit0, sin diagnósticos

node node_modules/eslint/bin/eslint.js src/api/client.ts src/api/asistente.ts tests/asistente-b1.test.cjs
exit0, sin diagnósticos
```

Casos: wire exacto/Bearer/señal/ID, UTF16, errores string/string[]/noJSON, sanitización,404 indistinguible, ambos429 y Retry-After válido/inválido,401 vigente/obsoleto, éxito Auth obsoleto, cancelación/red, malformados, sin reintentos/logs y sin wiring. No suites previas/RF27/globales repetidas. Typecheck abarca proyecto para compatibilidad, lint solo TS/CJS cambiados.

## RF, límites y pendientes

Preparación parcial de transporte RF24/25/26 y límites RF27, **sin cierre de RF ni habilitación de envío**. RF27 existente y sus reglas de limpieza/generaciones no cambian. Diseño institucional y API ratificada respetados; sin UI nueva (skill visual no necesaria).

No cambia backend, AdminWeb, orquestación, contratos, RF22, módulo15, RF28/P6 ni17D. Sin Git, PG/SQL/migraciones, SDK, red comercial/calls reales, proveedor, env, instalaciones, despliegues o activaciones. Composición backend DI OFF corresponde al agente paralelo: no se implementa ni certifica desde esta entrega frontend. No existe prueba endpoint vivo, SQL real, render/dispositivo, proveedor ni coherencia integral móvil/IA/AdminWeb. Futura integración UI y activación requieren autorización separada y gates backend/privacidad pendientes; no se presenta el cliente como chat operativo.
