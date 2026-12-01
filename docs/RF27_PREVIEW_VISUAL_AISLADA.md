# RF27 — Preview visual RN aislada

30/11/2026. Fase 4, módulo 18. Entrega local sin activación; RF27 sigue parcial.

## Archivos nuevos y alcance

- `src/preview/rf27/ChatVisualPreview.tsx`: composición y componentes reutilizables `PreviewProjectHeader`, `PreviewMessage`, `PreviewHistory`, `PreviewDisabledComposer`. Parámetros locales cerrados y tipados; no admite proyectos, textos, callbacks, sellos ni datos API. Sin barrel ni importación productiva.
- `tests/rf27-visual-preview.test.cjs`: únicamente pruebas focales nuevas.
- Este informe.

Estados: `acceso-pendiente`, `acceso-denegado`, `asistente-deshabilitado`, `vacio`, `mensajes`, `carga`, `error`, `proveedor-no-disponible`. Todos muestran exactamente **Vista previa — sin conexión**. Los tres primeros no crean nodos de proyecto, historial ni editor. Los restantes se rotulan **Escenario de acceso confirmado FICTICIO. No autoriza acceso real.**, incluido proveedor no disponible. Esto no confirma permisos del host.

Solo proyecto imaginario Jardín de papel y texto local inventado sin nombres personales, métricas, fechas ni cuotas. El editor tiene `editable={false}`, sin autofocus, sin teclado al foco ni callbacks; botón disabled sin onPress. Ningún envío por Intro, montaje, restauración o evento. Carga es texto ilustrativo con busy, no operación ni animación. Sin estado mutable, hooks, temporizadores o restauración.

## Diseño y referencias

Skill frontend-design cargada antes de diseñar. Leídos AGENTS raíz/móvil, DERCAS docx, adicendum, contrato, decisiones, estado, fases y `docs/diseno/RF27_HISTORIAL_CHAT_MOVIL.md`; memorias completas #258, #260, #263, #265. DESIGN.md no existe. Referencias `colors.ts`, `AuthLayout.tsx` y logo institucional (no modificado ni repetido en turnos).

Plan aplicado y revisado: consulta editorial alineada a izquierda, superficie secundaria para Tú, respuesta abierta con marcador primario y roles explícitos; se descartan avatares, sombras, burbujas alternadas y tarjetas métricas. Familia nativa, título20/28, cuerpo16/24, ayuda14/20, espacios8/16. Cinco colores existentes importados de tokens; dorado solo decorativo. Contrastes de referencia del diseño: texto/fondo10,03:1, texto/secundario8,54:1, fondo/primario7,38:1. Sin opacidad de texto deshabilitado.

SafeAreaView y ScrollView, ancho flexible máximo640, reflujo sin altura fija ni posiciones absolutas; mínimos del botón48dp. Escalado nativo sin límite añadido. Sin manipulación programática del foco ni anuncios de transcripción. No se afirma foco inicial/restauración: la preview carece de apertura/cierre y no está montada.

Antes de usar RN se leyó package.json: Expo~58.0.26, React Native0.88.1, React19.3. Consultados `https://docs.expo.dev/versions/v58.0.0/`, `https://docs.expo.dev/llms.txt`, enlace del índice `https://docs.expo.dev/develop/user-interface/safe-areas.md` y `https://reactnative.dev/docs/0.88/textinput`. Sin instalaciones.

## Verificaciones ejecutadas

En Frontend-SamProject con herramientas ya instaladas:

- `npm run typecheck`: PASS (tsc --noEmit).
- `npm run lint`: PASS (eslint ., sin errores ni warnings).
- `node --test tests/rf27-visual-preview.test.cjs`: **11/11 PASS**. Ocho estados, cambio a restringidos sin texto retenido, dependencias cerradas/sin efectos ni transporte e inexistencia de imports/registros de preview desde App/index/src productivos.

Primera ejecución focal10/11: el detector textual confundió la mención documental `ChatHost.` de un comentario con código. Se corrigió el detector para inspeccionar JS transpilado sin comentarios; ejecución final11/11. No se debilitó la lista permitida de imports ni se tocó código productivo.

Pruebas con transpileModule/VM y hosts RN/JSX simulados, patrón local sin renderer existente y sin instalar uno. No necesitan hooks porque los componentes son puros. Comprueban árbol declarativo, textos, props disabled/busy, ausencia de callbacks/autofocus/alturas fijas/opacidad y ocultación. No acreditan render nativo, contraste compuesto, scroll real, Safe Area física, foco, teclado externo, TalkBack/VoiceOver, texto grande o pantalla pequeña. El análisis estático de aislamiento no es certificación universal de seguridad.

## Fronteras preservadas y pendientes

Sin cambios App, navegación, Auth, ChatHost, reducer/adaptador, RF22, 17C, módulo15, backend, AdminWeb, contrato u orquestación. Sin fetch/HTTP, proveedor, endpoint/ruta, persistencia, caché, logs o cuotas. No se arrancó/probó Expo ni export/build; no suites globales ni repetición de las17/13/11 del núcleo/adaptador/host. Sin PostgreSQL, migraciones, dependencias ni operaciones Git.

RF27 solo tiene presentación ficticia aislada: no acredita conversación real, permisos, cuota, cumplimiento integral RF24–28 ni coherencia de cifras. Se respeta contrato precisamente al no consumir ni inventar endpoints; diseño documental e identidad conservados.

**Siguiente candidato: revisión visual en dispositivo, bajo autorización separada y con montaje de laboratorio aislado.** No conectar host/transporte/proveedor. Sigue ausente el productor real de confirmarAcceso; ningún escenario, ticket o flag de esta preview lo sustituye. Entrega detenida aquí.

## Revisión acotada del entorno — 30/11/2026

Autorización posterior: comprobar únicamente infraestructura YA operativa y, solo si estuviera lista, renderizar en laboratorio temporal aislado. Único archivo editado en este bloque: este informe; ESTADO corresponde al orquestador. Leídos AGENTS raíz/móvil, adicendum, contrato (ratificación RF27), fases, estado, diseño RF27 e informe existente; memorias #258/#260/#263/#265/#267 completas. DESIGN.md no encontrado. No se tomaron decisiones visuales ni se escribió código Expo/RN.

Comprobaciones PowerShell de solo lectura (sin inspección de secretos, búsqueda recursiva ni arranque):

| Comando / consulta | Resultado observado |
|---|---|
| `Get-Command adb -ErrorAction SilentlyContinue` | No disponible en PATH; esto NO significa que falte el cliente instalado. |
| Consulta exclusiva de `ANDROID_HOME` y `ANDROID_SDK_ROOT` | Ambas no definidas. |
| `Test-Path` de `$env:LOCALAPPDATA\Android\Sdk` y su `platform-tools\adb.exe` | Ambos existen; presencia de directorio/cliente, no acreditación del SDK completo ni de dispositivo listo. |
| `Get-Process -Name adb,emulator,qemu-system-x86_64,qemu-system-aarch64 -ErrorAction SilentlyContinue` | Sin coincidencias visibles para esos nombres. No prueba ausencia universal de procesos/dispositivos. |
| `Get-NetTCPConnection -State Listen -LocalPort 5037 -ErrorAction SilentlyContinue` | 0 resultados visibles; no se acredita servidor ADB operativo accesible en el puerto habitual. Errores silenciados: no certifica ausencia absoluta del demonio ni excluye otro puerto/contexto. |
| `Get-Command xcrun -ErrorAction SilentlyContinue` | No disponible en PATH en este entorno Windows; no se acredita simulador iOS accesible. |

**STOP: no se acreditó dispositivo/emulador YA listo y accesible.** No se ejecutó `adb devices`: aun existiendo el cliente fuera de PATH, podría iniciar automáticamente el servidor ADB al no disponer de evidencia de uno operativo. Tampoco `adb start-server`, emulador, conexión alternativa ni nueva infraestructura. No se afirma que no exista dispositivo físico conectado, ni se infiere ausencia del demonio por ausencia del cliente en PATH. Expo Go/development build instalado en dispositivo no comprobado por este bloqueo previo; no se invirtió en infraestructura.

Sin laboratorio temporal, montaje, render ni capturas creadas. Los ocho estados siguen SIN validación visual nativa: pendientes tamaños reales, reflujo/pantalla pequeña, texto ampliado, contraste compuesto, scroll/Safe Area, TalkBack/VoiceOver y teclado/foco. Los resultados 11/11, lint y typecheck anteriores son históricos, NO reejecutados ni evidencia visual.

No se ejecutaron pruebas (incluidas las 11 focales), lint, typecheck, Expo/Metro, export/build, instalaciones, cambios de dependencias/configuración/entry/App/rutas, HTTP de aplicación, host, proveedor, datos reales, PostgreSQL, migraciones ni operaciones Git. Sin cambios de componentes, Auth, navegación, backend, RF22, 17C, módulo15, AdminWeb u orquestación. Contrato y diseño preservados sin integración; RF27 continúa parcial y el productor real de confirmarAcceso sigue pendiente. Reanudar exige entorno previamente operativo y autorización compatible, sin deducir permiso para arrancarlo de este informe.
