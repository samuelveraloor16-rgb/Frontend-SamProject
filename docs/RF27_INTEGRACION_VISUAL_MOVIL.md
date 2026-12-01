# RF27 — Integración visual móvil limitada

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
