# RF-27 — Núcleo puro de sesión conversacional móvil

## Alcance y compatibilidad

Autorización limitada del 30/11/2026: módulo 18, reductor aislado, sin UI, HTTP, proveedor, persistencia ni integración. RF-27 queda **parcial**, no aceptado de extremo a extremo.

Referencias leídas: agents.md raíz y AGENTS.md móvil, DERCAS DOCX completo (extracción XML en memoria), ADICENDUM v1.2, FASES_Y_MODULOS, ESTADO, DECISIONES y contrato API (especialmente §19.1–19.4), `src/auth/SessionController.ts` y patrón focal `tests/rf22-panel.test.cjs`; Engram current_project/context/search. `docs/diseno/DESIGN.md` no existe. No decisiones visuales ni uso de APIs Expo/RN: no corresponde skill visual ni cambio de navegación.

Sin contradicción real: la ratificación actual habilita únicamente historial cliente volátil que §19.4 dejaba para bloque separado; no altera modalidad A del servidor ni el body futuro `{pregunta}`. La cuota 20/día UTC permanece exclusivamente backend. Se reutilizan conceptualmente usuario/generation/tokenVersion y descarte tardío de SessionController, sin importarlo, modificarlo ni copiar sus efectos. Las diferencias históricas de documentación no autorizan otras fases.

## Inventario: solo tres archivos nuevos

- `src/lib/ChatSessionReducer.ts`: tipos, estado inicial, eventos, reductor y comando declarativo.
- `tests/rf27-chat-session.test.cjs`: pruebas focales con Node instalado y transpileModule TypeScript local; patrón ya existente.
- `docs/RF27_NUCLEO_SESION_PURO.md`: este informe.

No archivos existentes editados. No backend, AdminWeb, RF22, módulo15, 17C, Auth, contrato ni orquestación. Sin Git, instalaciones, PostgreSQL, migraciones, global tests o red.

## Semántica verificable

- `abrir` inicia siempre sesión nueva autenticada por el host, incluso con mismo proyecto; recibe identidad local mínima, no JWT. `contexto` igual conserva; distinto/nulo limpia y cierra, sin apertura implícita. Un contexto malformado al abrir/cambiar limpia fail-closed.
- `cerrar`, `logout` y `acceso-invalidado` retiran contexto, mensajes y pendiente. Son eventos explícitos: el núcleo no observa Auth, permisos ni navegación por sí mismo.
- Host debe despachar cambios de usuario/proyecto/sello/acceso **antes** de aceptar más eventos. Cambio de espacio se representa cerrando/invalidando el contexto de proyecto; no se resuelve espacio desde cliente.
- `preguntar` emite a lo sumo un comando pendiente; texto no blanco se preserva literal. Payload exacto `{pregunta}`, sin historial, testigos, contexto de proveedor ni herramientas. Contexto y token son metadatos locales separados, no body ni credencial. Ningún ejecutor está creado.
- Cada apertura y solicitud avanza serial BigInt explícito del estado; sesión + operación impiden ABA, duplicados y reapertura del mismo proyecto dentro de la cadena de estado. **Conservar estado cerrado y seriales mientras puedan llegar eventos antiguos**; no sustituirlo por initialChatState ante cierre ni mezclar eventos entre instancias independientes. Estado no serializable JSON deliberadamente: no hay persistencia/restauración.
- Respuesta/error exige mismo contexto, sesión y operación pendiente. Mismatch no elimina ni bloquea operación válida. Duplicados/tardíos no agregan mensajes. Respuesta vacía/error desconocido inválido no finalizan operación: host futuro debe transformar fallos de transporte/salida inválida en evento de error explícito conocido, sin timeout ambiental en este bloque.
- Errores son mensajes tipados distintos de respuesta IA; solo catálogo genérico, nunca Error/cause/body/stack crudos. `limite` muestra rechazo informado, sin estimar consumo, saldo, reset, reembolso ni contar cuotas.
- Máximo 50 **mensajes totales**, preguntas + respuestas + errores; recorta los más antiguos en cada append. Puede quedar un turno incompleto al recortar: no se inventa retención por pares.
- Validación mínima de identidad/string y enteros seguros de sello, sin mutar ni coercionar; copias allowlist congeladas, arrays/mensajes/comandos congelados. Sin reloj, UUID, I/O, imports, listeners, retries ni logs.
- No se crea límite temporal ni longitud máxima de texto del núcleo. §19.2 ya fija 2000 UTF-16 para eventual DTO HTTP; este núcleo no es DTO ni integración y no autoriza eludir esa validación futura.

## Validación realizada

Desde Frontend-SamProject, herramientas **ya instaladas**:

```text
node node_modules/typescript/bin/tsc --noEmit
TYPECHECK_EXIT=0
node node_modules/eslint/bin/eslint.js .
LINT_EXIT=0
node --test tests/rf27-chat-session.test.cjs
17 tests, 17 pass, 0 fail, 0 skipped
```

Typecheck/lint también se ejecutaron en la primera corrida sin diagnósticos; repetición posterior solo para registrar códigos explícitos, no sumar evidencia duplicada. Única suite de pruebas ejecutada: archivo nuevo RF27. El sandbox del test no ofrece require/reloj/red/storage; no acredita runtime móvil.

Cobertura: apertura, cierre/logout/invalidez, aislamiento por cuatro campos, reapertura/ABA, tardíos y duplicados, un pendiente, mismatch que conserva operación válida, cuatro errores, texto inválido/literal/largo, corte50 con todos los tipos, entradas frozen, allowlist y determinismo.

## Límites y siguiente bloque recomendado (NO autorizado)

No UI/historial visible real ni aceptación completa RF27; no ejecución HTTP, cuota real o coherencia móvil/IA/AdminWeb. Sin garantía de revocación instantánea offline: el host debe notificar pérdida de acceso; limpiar referencias no borra físicamente heap ni copias conservadas por llamadores. No escribir snapshots ni textos en caché, telemetría, almacenamiento o logs. Texto libre puede contener información sensible pegada por usuario: no se afirma sanitización mágica; nunca aceptar transcript/testigos privados como eventos. Solo preguntas y respuestas públicas recibidas en una futura composición autorizada.

Recomendación siguiente: bloque **móvil aislado de adaptación del ciclo de vida**, sujeto a autorización expresa, que traduzca sellos Auth y cierre/desmontaje/cambio de proyecto en eventos y pruebe orden de invalidación y ausencia de retención. Puede usar ejecutor falso exclusivamente de pruebas. NO autoriza conectar endpoint, proveedor, UI/botón Preguntar, AsyncStorage ni modificar AuthSessionController. La futura conexión exige autorización separada y mantener gates backend/privacidad pendientes.

Contrato API e identidad visual respetados: ninguna ruta consumida/inventada, ninguna métrica calculada ni interfaz visual alterada.
