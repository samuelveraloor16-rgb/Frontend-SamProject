# Paridad del asistente universal: resultados y límites

El arnés ejecuta `ChatComposer` con `ChatUniversalSubmission` real y almacenamiento/transporte/sesión sintéticos. Las pruebas históricas se migraron al DTO universal; no existe en ese DTO un snapshot de estado ni motivos remotos. Las siete pruebas antes vacuas se reemplazaron por dos casos 200/202 y cinco 400/403/404/429/503 con intención, vista y UUID comprobados en el transporte simulado. No se simula el estado de un proveedor externo.

Contraste de familias históricas (cada familia incluye todas sus variantes de tabla):

1. **Consumo:** el DTO universal muestra `consumidas`, `limite`, `saldo`, `zona` y `refillEn` literalmente. Foreground se prueba con `ChatScreen` y AppState simulados.
2. **Diagnósticos remotos:** no existen en el DTO universal; no se inventa un motivo. Los errores 503 se prueban como inciertos y los dos envelopes 429 como cuota o frecuencia.
3. **Saldo cero:** el servidor decide admisión; el contrato contempla orientación gratuita. No se presenta el saldo como garantía de autorización ni se calcula localmente.
4. **503 y continuidad:** misma clave y payload tras incertidumbre; no se habilita otra intención. Se preserva el aviso de posible consumo.
5. **Privacidad:** primera consulta local sin petición de consentimiento; controles explícitos y aviso remoto histórico separados en Configuración. El aviso versionado no se altera.
6. **Límites:** los hooks están simulados, no hay renderer nativo ni validación física ni E2E con backend desplegado. StrictMode real no se certifica con estos dobles.

La evidencia es focal y sintética. No afirma equivalencia E2E móvil/backend ni coherencia de tres clientes.

El aviso remoto histórico conserva la referencia anterior a UTC y se presenta explícitamente como histórico, con aclaración de la ventana actual por zona. Si se requiere un nuevo aviso jurídico remoto, debe versionarse y coordinarse por separado; no se cambió el consentimiento aceptado.

## Matriz individual de los 31 fallos históricos

`O` significa expectativa literal obsoleta frente al contrato universal; `R` significa garantía vigente o regresión que requiere prueba o corrección. `P` indica correspondencia parcial, no migración completa. Las filas son las 31 pruebas identificadas en la ejecución de 48; no implican 31 defectos funcionales. La nueva aclaración de Configuración distingue el texto remoto histórico de la ventana vigente sin cambiar el aviso versionado.

| N | Caso histórico | Tipo y correspondencia verificable / pendiente |
|---|---|---|
| 1 | Contador 3/10 saldo 2 | O formato y query key; reemplazo `contador universal muestra literalmente consumo...` verifica cuota literal, zona y reposición sin resta ni consulta periódica inmediata. |
| 2 | GET inicial fallido | R ausencia de cero falso/editor; reemplazo `GET fallido inicial muestra no disponible...` actualizado al texto universal. |
| 3 | Cuota compartida agotada | O DTO histórico y bloqueo incondicional; reemplazo `saldo cero es literal y el servidor decide admisión con 429...` comprueba cero, envío explícito y espera indicada. Orientación gratuita existe en el contrato. |
| 4 | CUARENTENA | O campo ausente; reemplazo `503 no expone... CUARENTENA` inyecta texto no confiable y verifica estado incierto sin atribución. |
| 5 | RETRY_AFTER_REMOTO | O campo ausente; reemplazo `503 no expone... RETRY_AFTER_REMOTO`; espera real de 429 cubierta por casos 30–31. |
| 6 | RPM | O campo ausente; reemplazo `503 no expone... RPM`. |
| 7 | TOKENS_USUARIO | O campo ausente; reemplazo `503 no expone... TOKENS_USUARIO`. |
| 8 | TOKENS_GLOBAL | O campo ausente; reemplazo `503 no expone... TOKENS_GLOBAL`. |
| 9 | NUEVO_MOTIVO | O campo ausente; reemplazo `503 no expone... NUEVO_MOTIVO`. |
| 10 | __proto__ | O campo ausente; reemplazo `503 no expone... __proto__`. |
| 11 | Etiqueta consumo legacy | O versión antigua ausente; reemplazo `consumo universal no atribuye...` verifica saldo literal sin inferir admisión. |
| 12 | Doble toque, spinner e historial | R; reemplazo usa DTO 200 universal y comprueba un POST, spinner accesible, editor bloqueado y respuesta literal en controlador. |
| 13 | GET fallido tras éxito | R; reemplazo conserva respuesta del controlador y presenta consumo no disponible. |
| 14 | Foreground refresca consumo | R; se restauró listener solo con pantalla enfocada; reemplazo ejecuta `ChatScreen` real con AppState simulado y verifica cleanup. |
| 15 | Retirada y siguientes consultas | R; reemplazo ejecuta tres respuestas DTO 200 válidas y retiro confirmado una sola vez sin gate local. |
| 16 | Configuración back/sin polling | R; reemplazo verifica cierre, lecturas y ausencia de POST/polling en el turno simulado. |
| 17 | 403 consentimiento remoto | O universal 403 es revocación/contexto, no consentimiento remoto; reemplazo `403 universal no presupone consentimiento...` verifica cierre de acceso, sin historial, modal ni aceptación automática. |
| 18 | Snapshot EGRESO_DESACTIVADO | O campo ausente; reemplazo `snapshot universal 0/10 saldo 10...` prueba dato literal e indeterminación mediante 202. |
| 19 | Snapshot CONCURRENCIA | O campo ausente; reemplazo `snapshot universal 1/10 saldo 9...`. |
| 20 | Snapshot RESTRICCION_REMOTA_SIN_PLAZO | O campo ausente; reemplazo `snapshot universal 2/10 saldo 8...`. |
| 21 | Snapshot CUARENTENA_O_RETRY_AFTER | O campo ausente; reemplazo `snapshot universal 3/10 saldo 7...`; 429 en 30–31. |
| 22 | Snapshot RPD | O campo ausente; reemplazo `snapshot universal 4/10 saldo 6...`. |
| 23 | Snapshot TPM | O campo ausente; reemplazo `snapshot universal 5/10 saldo 5...`. |
| 24 | Snapshot TPD | O campo ausente; reemplazo `snapshot universal 9/10 saldo 1...`. |
| 25 | Snapshot ESTADO_ADMISION_NO_VERIFICABLE | O campo ausente; reemplazo `snapshot universal 10/10 saldo 0...`. |
| 26 | Éxito y dos 503 | O nueva clave tras incertidumbre; reemplazo verifica dos 503 de misma clave/payload, respuesta previa y contador literal. |
| 27 | Refresh tras 429 | O DTO/bloqueo antiguos; reemplazo verifica snapshot 10/0 y refresh 0/10 desde servidor. |
| 28 | GET fallido tras restricción | O diagnóstico remoto ausente; reemplazo prueba snapshot cero seguido de GET fallido sin mostrar valor anterior. |
| 29 | Groq OFF y cuota agotada | O flag no forma parte del DTO universal; reemplazo comprueba saldo cero, rechazo 429 y ausencia de consentimiento remoto. |
| 30 | 429 compartido | R Retry-After y cuota son del servidor; reemplazo `POST429 universal cuota...` verifica mensaje sanitizado, espera y siguiente intención explícita; transporte valida envelope exacto. |
| 31 | 429 ambiguo | R no atribuir cuota cuando throttling técnico; reemplazo `POST429 universal frecuencia...` verifica mensaje diferenciado, espera e intención siguiente; transporte valida envelope exacto. |

## Siete casos anteriormente vacuos

| Caso histórico | Reemplazo ejecutado |
|---|---|
| Gate proveedor desactivado | Consulta local 200: DTO sin campos remotos; intención y UUID en transporte, respuesta literal y cero llamadas de consentimiento. |
| Gate invocación indisponible | Consulta local 202: intención y UUID en transporte; estado pendiente sin polling ni consentimiento. |
| Restricción remota ausente, variante 1 | POST 400: payload/UUID verificados, error sanitizado sin inferencia remota. |
| Restricción remota ausente, variante 2 | POST 403: payload/UUID verificados, cierre y descarte de datos. |
| Restricción remota ausente, variante 3 | POST 404: payload/UUID verificados, cierre y descarte de datos. |
| Restricción remota ausente, variante 4 | POST 429: payload/UUID verificados, rechazo sanitizado sin atribuir proveedor. |
| Restricción remota ausente, variante 5 | POST 503: payload/UUID verificados, resultado incierto y sin inventar causa. |

Estos códigos y respuestas son dobles de transporte; no prueban servicio real ni proveedor remoto. Se retiraron las opciones muertas del fixture. Última suite focal: 48/48, sin omisiones; StrictMode nativo no acreditado.
