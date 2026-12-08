# RF27 — Integración visual móvil limitada

## Rediseño del chat — 08/12/2026

El contexto autorizado encabeza una conversación desplazable y un editor fijo dentro del área segura; el logo existente se muestra sin modificar. El contador presenta solo consultas consumidas y límite devueltos por servidor. Configuración concentra consentimiento, aviso íntegro, retirada, detalles de consumo y ayuda; errores de consumo, mensajes operativos y ausencia de admisión permanecen visibles en el chat. No cambia el flujo de acceso, consentimiento o transporte; no se añade polling ni historial persistente. El servidor sigue siendo fuente única y el contador no representa consultas completas garantizadas.

Dirección: colores institucionales, tipografía nativa y alineación izquierda; pregunta con fondo verde suave, respuesta abierta, sin avatares ni tarjetas repetitivas. Autocrítica: la composición evita cifras de ejemplo y prioriza texto real, pero su ajuste en pantallas pequeñas, con fuente grande, teclado, lectores y la transición entre modales iOS requiere validación física; no hay captura ni QA nativo acreditados. Expo SDK 58 y su documentación versionada consultados. `DESIGN.md` no existe; se consultó el diseño RF27 disponible.

Pruebas focales con hooks y transporte simulados: 208 casos, consentimiento/duplicados/errores/sesión y menú; typecheck y lint. Metro existente generó bundle Android HTTP 200. No se ejecutó inferencia ni aceptación por el usuario. El 503 histórico sigue sin causa acreditada y no se afirma coherencia numérica real con otros clientes.

Guía: abrir Expo Go en la LAN existente, entrar al proyecto y pulsar Preguntar. Usar Configuración para leer aviso y consultar o retirar consentimiento; escribir pregunta autocontenida y decidir explícitamente si aparece el aviso. Comprobar teclado, retroceso y lector de pantalla en dispositivo. Si consumo no se actualiza, no asumir cero, reembolso ni ausencia de efecto; revisar estado antes de una nueva acción manual.

## Regresión de consentimiento persistente — actualización 08/12/2026

Sustituye exclusivamente el pendiente de suites históricas de la sección siguiente: sus fixtures y expectativas se adaptaron al GET de consentimiento asíncrono, aceptación persistente y body `{pregunta}`, conservando los escenarios de rechazo/back, validación, duplicados, errores, cuota, aislamiento de sesión/proyecto, StrictMode e historial. El hang anterior provenía de pruebas que intentaban aceptar antes de que terminara el GET y esperaban un POST que nunca empezaba; el arnés actualizado resuelve explícitamente las peticiones esperadas. No se modificó código productivo en esta revisión.

En una sola ejecución: `node --test tests/chat-groq.test.cjs tests/chat-groq-component.test.cjs tests/chat-consentimiento.test.cjs tests/asistente-b1.test.cjs tests/rf27-chat-session.test.cjs tests/rf27-chat-lifecycle.test.cjs tests/rf27-chat-host.test.cjs tests/rf27-visual-integration.test.cjs tests/rf27-visual-preview.test.cjs` → **207 pruebas únicas PASS, 0 fallos, 0 omitidas/canceladas**. Evidencia `.expo/consentimiento-tests.tap`. `npm run typecheck` y `npm run lint` → exit 0.

El cliente HTTP real se ejecuta contra respuestas JSON y transporte ficticios para secuencias GET consentimiento → POST consulta → GET consumo en éxito, 400, 429, 503, fallo de red y timeout; se comprueba body, Bearer, lectura posterior y ausencia de retry. Los timeouts temporizados de POST/DELETE consentimiento comprueban abort best-effort, GET posterior, estado incierto, doble toque y respuesta tardía; cambio de usuario durante el timeout impide una lectura con la sesión nueva. No representan HTTP real, cronometraje de red físico ni garantías de cancelación o ausencia de efecto remoto. El componente se ensaya con hooks/elementos RN simulados, **sin renderer nativo**. No se ejecutaron inferencias ni se aceptó por el usuario; QA Android físico y accesibilidad real pendientes. La causa del 503 histórico no se conoce.

## Consentimiento persistente — adaptación parcial, 08/12/2026

Esta sección sustituye las afirmaciones históricas de aceptación por petición. El cliente consulta `GET /asistente/consentimiento` antes de cada envío y al abrir/volver a primer plano; solo reconoce `groq-aviso-v1.0` y falla cerrado si la lectura o versión no son verificables. Tras la aceptación explícita envía `POST /asistente/consentimiento` con `{version}` y reconsulta antes de enviar `{pregunta}`; la retirada tiene confirmación explícita, usa DELETE sin body y reconsulta. Ante fallo incierto de mutación se reconsulta sin reintentarla ni enviar automáticamente. El aviso íntegro incorpora las dos sustituciones del contrato; la interfaz permite leerlo y retirar, advirtiendo que despachos ya iniciados no se revierten. El 403 literal de consentimiento no invalida el acceso al proyecto. Historial y sesión anteriores se mantienen en RAM; backend decide la autorización real y el consumo.

Pruebas ejecutadas: `node --test tests/chat-consentimiento.test.cjs tests/rf27-chat-session.test.cjs tests/rf27-chat-lifecycle.test.cjs tests/rf27-chat-host.test.cjs`: 49 PASS. Typecheck y lint: exit 0. Metro existente generó bundle Android HTTP200 (12514943 bytes). Las pruebas nuevas usan JSON/HTTP y host ficticios, no dispositivo ni proveedor. Las suites históricas `chat-groq.test.cjs` y `chat-groq-component.test.cjs` siguen codificando consentimiento por envío y necesitan actualización: la ejecución conjunta mostró fallos y expiró a los 120s; no se acredita regresión integral verde. Tampoco se acredita prueba de renderer nativo, timeout real de mutación, ni consumo por HTTP completo tras éxito/error con el nuevo flujo. No se ejecutó inferencia ni se aceptó en nombre del usuario. La causa del 503 histórico permanece desconocida.

Guía Android pendiente de validación real: en Expo Go conectado a la misma LAN abrir `exp://192.168.11.110:8081`, entrar con la cuenta habitual, abrir proyecto → Preguntar, leer el aviso completo y decidir. Una aceptación habilita consultas posteriores sujetas a revalidación del servidor; «Leer aviso de privacidad» y «Retirar consentimiento» permiten revisarlo o retirarlo. Un fallo de red/servidor puede dejar incierto el resultado de una acción o consumir cuota: consultar estado/consumo antes de decidir otra acción, sin asumir reembolso. LAN HTTP es solo desarrollo, no seguridad de producción. No se probó dispositivo ni conectividad telefónica en esta entrega.

## Actualización funcional autorizada — 08/12/2026 (prevalece sobre el informe histórico inferior)

La pantalla productiva ya envía consultas reales por el cliente HTTP existente; no usa mocks por defecto. Contrato §22.5.0 prevalente y respuesta §22.3 ratificados por Backend: POST200 contiene **solo `{respuesta:string}`** y GET devuelve `groq-por-llamada-v2`. La disponibilidad remota y el recorrido autenticado real aún no se acreditan desde móvil.

### Cambios

- `src/api/asistente.ts`: `consultarAsistenteGroq` exige aceptación de `groq-aviso-v1.0` por petición y envía únicamente pregunta literal + aceptación; no manda historial, nombre de proyecto ni identidad extra. Reutiliza Bearer/401 del cliente actual. Lectura propia `obtenerConsumoAsistente`, validación v2 y compatibilidad de lectura legacy. B1 histórico queda aislado del compositor activo, sin fallback de aceptación.
- `src/lib/avisoGroq.ts`: tres párrafos canónicos íntegros, comparados literalmente con el contrato en pruebas. No aceptación implícita/persistida ni promesa de anonimización/ZDR comprobado.
- `src/lib/ChatSubmission.ts`: cerrojo síncrono desde abrir el aviso hasta terminar el intento/actualización de consumo. Un aceptar = un POST; no aceptar/Android back no envían. Guards por sesión/proyecto/operación y descarte de callbacks tras cierre/logout/cambio. Sin retries, cola ni replay por timeout. Plazo local 20s para POST y 10s para GET, cancelación best-effort sin promesa de retirada remota.
- `src/components/ChatComposer.tsx`: editor multilínea sin recorte destructivo (límite 2000 UTF-16), modal desplazable con aviso/version completos, «Aceptar y enviar»/«No aceptar», borrador conservado al negar/error, estado ocupado accesible y controles de 48dp. TanStack Query propio por usuario/generación/credencial/proyecto/sesión local; `retry:false`, `staleTime:0`, `gcTime:0`. No cachea transcripciones ni aceptación. El montaje del coordinador tolera cleanup/setup de StrictMode.
- Consumo: muestra `consumidas / limite`, `saldoEfectivo` como admisiones iniciales v2, cargos/reservas y uso confirmado, literalmente del servidor; **sin restas, cuota optimista, cálculo de tokens/métricas o bolsa global adicional**. Proveedor activo = gate de egreso, disponibilidad = snapshot local, nunca «Groq conectado». Un GET fallido no inventa ceros ni retira respuestas; marca lectura anterior desactualizada. Relectura tras cada intento POST (incluidos 400/429/503/red/timeout) y al regresar a foco/foreground. Tras401/logout/cambio de identidad no se inicia GET con la cuenta nueva para un intento antiguo: prevalece la invalidación Auth existente.
- `src/lib/ChatSessionReducer.ts`: mensajes de error seguros para validación, permisos, proyecto, cuota/frecuencia y proveedor/red; no eco de cuerpos/stacks, reembolsos ni afirmación de que un fallo no consume. Seriales, máximo50 y reglas de purga originales conservados.
- `src/screens/ChatScreen.tsx`: monta el compositor **solo después** de la comprobación real proyecto/espacio/flag existente y nombre autorizado; mantiene historial literal con roles Tú/Asistente/Aviso. Teclado/scroll/área segura y aviso de límite.403/404 retiran autorización/historial y presentan mensaje seguro; invalidan lectura de espacio para ocultar Preguntar según RF08. No cambia Auth, navegación, Host, ciclo de vida ni permisos backend.
- Pruebas nuevas: `tests/chat-groq.test.cjs`, `tests/chat-groq-component.test.cjs`. Actualizadas las expectativas históricas de compositor inerte en `tests/asistente-b1.test.cjs` y `tests/rf27-visual-integration.test.cjs`; el preview separado sigue inerte.

### Historial, privacidad y diseño

Máximo50 mensajes en RAM **solo mientras la conversación permanece abierta y autorizada**. Volver/cerrar/blur/desmontar/cambio de proyecto o usuario/logout/revocación purgan; reabrir inicia otra conversación. No se restaura historial ni se amplía retención. No se envía historial al backend: las preguntas deben ser autocontenidas sobre el proyecto actual; no se promete memoria semántica remota. Negar el aviso conserva el borrador dentro de la conversación abierta, no al salir de ella.

Skill frontend-design aplicada: mismos tokens #245B4A / #DCE9DF / #D5C78E / #F7F8F5 / #34413A, tipografía nativa, alineación izquierda y roles/superficies del diseño RF27 vigente. Sin rediseño, nueva fuente, logos por turno, cálculos ni acciones de escritura del asistente. Solo contexto por proyecto; no se inventa endpoint de conversación global de espacio. RF24–27 quedan integrados en móvil por proyecto; RF22 se respeta como fuente única backend, sin nuevo cálculo ni coherencia real entre tres clientes acreditada. RF28 no se amplía: se preserva literalmente la indisponibilidad de estimación/respuesta parcial que entregue el backend.

### Verificación y evidencia

```text
node --test --test-reporter=tap tests/chat-groq-component.test.cjs tests/chat-groq.test.cjs tests/asistente-b1.test.cjs tests/rf27-chat-session.test.cjs tests/rf27-chat-lifecycle.test.cjs tests/rf27-chat-host.test.cjs tests/rf27-visual-integration.test.cjs
183 tests, 183 pass, 0 fail, 0 skipped (una ejecución final, no suma de iteraciones)
npm run typecheck → exit0
npm run lint → exit0
```

Evidencias locales: `.expo/chat-groq-tests.tap`, `.expo/chat-groq-checks.log`, `.expo/chat-groq-bundle.json`. Bundle Android generado por **Metro existente** mediante GET de `/index.bundle?platform=android&dev=true&minify=false`: HTTP200,12504160bytes; contiene API LAN vigente, aviso/version, compositor y cliente Groq. Archivo temporal `C:/Users/samue/AppData/Local/Temp/opencode/samproject-chat-android.bundle.js`. Sin nuevas instalaciones, arranques/reinicios, EAS ni cambios de hosts/.env. No es build firmado ni prueba física.

Pruebas con fixtures HTTP y hooks/elementos RN simulados: JWT/body exactos, negativas/Android onRequestClose sin POST, doble envío/confirmación, StrictMode, cierre/blur/ABA/logout/usuario/proyecto, permisos/flag false, errores saneados, POST→GET real del cliente contra fixtures para éxito/400/429/503/red/timeout, lectura v2/legacy, null/incertidumbre, GET fallido preservando respuesta, saldo sin cálculo y literalidad de respuestas parciales. No renderer React nativo ni acreditación física de TalkBack/teclado/back/zoom.

### Android: guía breve y pendientes

1. PC y teléfono en la misma red privada; en Expo Go abrir `exp://192.168.11.110:8081`.
2. Si la sesión anterior expiró/rotó, iniciar sesión con la cuenta existente desde la app; no crear otra cuenta.
3. Entrar al espacio y proyecto, pulsar **Preguntar**, escribir una pregunta autocontenida y pulsar **Enviar**. Leer el aviso completo y decidir **Aceptar y enviar** o **No aceptar**.
4. Con aceptación, comprobar respuesta literal y consumo actualizado; al negar/back del aviso no debe enviarse nada y se conserva el borrador. Volver/cerrar la conversación borra sus turnos; reabrir comienza vacía.

API `http://192.168.11.110:3007/api/v1` es el entorno LAN **de desarrollo autorizado**, no cumplimiento HTTPS de producción. ADB no está en PATH: no se acreditó dispositivo/emulador adjunto ni QA Android real. No login/JWT de usuario automatizado, inferencia real, datos personales, claves de proveedor ni secretos leídos. QA autenticado/recepción remota real, lectura física del aviso, teclado/scroll y accesibilidad siguen pendientes del usuario. Backend comunicó certificado vencido en Admin global8443; preexistente/fuera de alcance, no se verificó ni intervino aquí. Sin Git, cambios backend/AdminWeb/cuentas/PG ni documentos de orquestación/diseño.

---

## Informe histórico (30/11/2026; estado inerte superado arriba)

30/11/2026. Implementación local autorizada, sin aceptación de producto ni cierre de RF27/Fase 4.

## Alcance y referencias

- AGENTS raíz/móvil, DERCAS (RF08/RF24/RF27 e historial de sesión), adicendum v1.2, contrato vigente (ratificación RF27, GET proyecto/espacio), fases, estado y decisión de mantener React Navigation consultados. No se modifican documentos de orquestación ni diseño.
- Skill `frontend-design` aplicada y `docs/diseno/RF27_HISTORIAL_CHAT_MOVIL.md` seguido. `DESIGN.md` no existe. Composición de consulta institucional alineada a la izquierda, tipografía nativa, superficies verde suave para pregunta y respuesta abierta, sin avatares ni mensajes generados. Paleta #245B4A / #DCE9DF / #D5C78E / #F7F8F5 / #34413A. No repetir Logo.png por turno.
- Expo major 58 verificado en package.json; documentación https://docs.expo.dev/versions/v58.0.0/ consultada antes de implementar RN. Lifecycle contrastado con https://reactnavigation.org/docs/use-focus-effect/ (7.x).

## Archivos de esta entrega

1. `src/screens/ChatScreen.tsx` — pantalla nueva, intención y comprobación por ticket/sello, presentación protegida y cleanup scoped.
2. `src/components/ChatDisabledComposer.tsx` — compositor visual compartido, sin entrada de texto ni eventos de envío.
3. `src/lib/ChatHost.ts` — suscripción/notificación síncrona de cambios del host real, incluida Auth y revocación explícita; sin segundo estado conversacional.
4. `src/navigation/types.ts` — ruta `Chat: { proyectoId: string }`.
5. `src/navigation/AppNavigator.tsx` — registro de esa pantalla solo en el árbol autenticado existente. Sin cambio de linking/Auth/transiciones.
6. `src/screens/ProyectoScreen.tsx` — GET espacio existente para mostrar «Preguntar» únicamente con flag true y acción onPress explícita. Foco del proyecto no abre chat ni confirma acceso.
7. `src/preview/rf27/ChatVisualPreview.tsx` — extracción del compositor compartido; escenarios, rotulación, texto ficticio y propósito aislado conservados. Nunca se monta ChatVisualPreview en producción.
8. `tests/rf27-visual-integration.test.cjs` — 23 pruebas focales nuevas.
9. `tests/rf27-visual-preview.test.cjs` — adaptación exclusiva del loader/lista de dependencias permitidas para el compositor compartido; suite histórica NO ejecutada.
10. `docs/RF27_INTEGRACION_VISUAL_MOVIL.md` — este informe.

El cambio previo autorizado de tres líneas de `AGENTS.md` móvil pertenece al primer paso ya informado; no se vuelve a modificar aquí.

## Frontera de acceso y ciclo de vida

- Reutiliza `useChatHost` del provider existente en App; no monta otra Auth, SessionController o host. Historial y pendientes proceden exclusivamente del snapshot real, no de un reducer/snapshot duplicado en la pantalla.
- Apertura voluntaria de ruta crea ticket; `ChatAccessConfirmation` real comprueba GET `/proyectos/:id` y GET `/espacios/:id` mediante cliente de sesión existente, IDs estrictos y `asistenteActivo === true`. Ni ruta, caché ni visibilidad del botón conceden permiso.
- Mientras no termine la comprobación y lectura del nombre, solo marco genérico. El adaptador devuelve booleano: después de true se realiza otro GET proyecto existente para obtener el nombre, nunca de parámetros/caché. Error, identidad incorrecta o ausencia de nombre cierran acceso; ningún cuerpo/error crudo llega al historial.
- Los estados de denegación, flag false, timeout o error del verificador bool se presentan cerrados con «No se pudo verificar el acceso. Este proyecto no está disponible o no tienes acceso». No se atribuye una causa que ese booleano no diferencia.
- Sello, dueño local de efecto, proyecto, sesión del núcleo y ticket original limitan callbacks. Cleanup en blur/back/cerrar/unmount/cambio de proyecto elimina suscripciones, comprobaciones y metadatos de ESA apertura mediante dispose del verificador e invalidarTicket; nunca dispose/cerrar global desde cleanup de la pantalla. A-B-A y setup/cleanup/setup no permiten al T1 purgar T2.
- Host notifica síncronamente logout/cambio de usuario y `notificarRevocacion`; se purgan núcleo y metadatos locales. Render además exige foco, proyecto y sesión coincidentes y sello vigente, retirando contenido del árbol visible/accesible. No se guardan transcripciones para animaciones ni navegación.
- Campo siempre editable=false, showSoftInputOnFocus=false, sin onChangeText/onSubmitEditing, botón disabled sin onPress. Texto explícito de asistente no disponible. No se invoca preguntar ni transporte desde UI. Los turnos de prueba son inyectados únicamente por el fixture para comprobar presentación y rechazo de resultados tardíos.

## Verificación ejecutada

Desde `Frontend-SamProject`, con herramientas instaladas:

```text
node --test tests/rf27-visual-integration.test.cjs
23 tests, 23 pass, 0 fail, exit 0
npm run typecheck
tsc --noEmit, exit 0
npm run lint
eslint ., exit 0
```

Hubo iteraciones de esta misma suite NUEVA (19, 21 y 23 casos); el resultado final acredita 23 casos distintos, no la suma de ejecuciones. No se ejecutaron suites históricas 56/30/17/13/11 ni suites globales. Typecheck/lint también se ejecutaron antes de finalizar; resultado final arriba.

Cobertura focal: ruta explícita/tipada, flag de origen, pendiente sin filtración, denegación/deshabilitación/respuesta malformada/error, nombre fresco posconfirmación, error posterior de nombre, compositor completamente inerte, historial/errores desde Host, logout/user/revocación/blur/unmount/back/cerrar, A-B-A, StrictMode simulado, reapertura, fallo tardío de nombre y respuesta obsoleta T1 invisible en T2. Router StackRouter real instalado comprueba navegación/retroceso ejecutando la expresión onPress extraída; no se renderiza el navigator nativo.

## Límites y pendientes

- VM con elementos RN y hooks simulados y render explícito: NO renderer React real ni acreditación de useSyncExternalStore/commit/concurrencia o StrictMode en runtime. El fixture registra las notificaciones reales del Host; no sustituye validación de montaje real.
- Sin dispositivo/emulador, capturas ni revisión física de layout, texto dinámico, teclado externo, VoiceOver/TalkBack, foco accesible, botón Android/back nativo o gestos. Estos siguen pendientes. No afirmar conformidad integral WCAG ni apariencia aprobada.
- GET con respuestas simuladas en las pruebas; sin red real, PostgreSQL, migraciones ni validación del despliegue backend corregido. La lectura puntual no es atómica ni autorización permanente; no detecta revocaciones remotas/offline sin notificación. La acción de origen refleja la última respuesta de su query, no una suscripción remota. Backend conserva todos los permisos.
- Un 401 de credencial Auth vigente conserva invalidación global legítima, aun si llega tras reapertura de chat. No se modifica ni debilita SessionController/HTTP/Auth. El mismo contexto conversacional nuevo no crea otra sesión Auth.
- No se habilitan consultas reales, endpoint de asistente, API privada, proveedor, cuota móvil, métricas, persistencia ni logs. No cambios backend/RF22/17C/módulo15/AdminWeb, paquetes/configuraciones, instalaciones o Git. Sin estimaciones reales ni aceptación RF24/25/26/27/Fase4.
- Contrato API y diseño respetados dentro del alcance expresamente autorizado. RF27 permanece parcial; campo/envío/proveedor continúan bloqueados. Detenido para revisión del orquestador.
