# RF03 — Recuperación en Expo Go (desarrollo)

Se conserva `samproject://reset` para la app instalada. En desarrollo, Expo Go
acepta exclusivamente `exp://<hostUri del manifest actual>/--/reset`.
`Constants.expoConfig.hostUri`, `executionEnvironment === 'storeClient'`,
`expoVersion` presente y `__DEV__` habilitan ese destino; sin ellos falla cerrado.
No se instala `expo-linking`: se usa `expo-constants` 58.0.16 existente.

## Base que debe configurar Backend

`FRONTEND_URL` debe ser **la base completa anterior**, sin query, fragmento ni
barra final. Backend añade el parámetro de recuperación. No usar la dirección
HTTP de la API ni el enlace raíz de Metro sin `/--/reset`. En producción usar
`samproject://reset`; los enlaces `exp` quedan bloqueados.

Para obtener la base de la configuración actual con Metro ya disponible, en
PowerShell (solo consulta el manifest; no solicita recuperación ni correo):

```powershell
$metro = Read-Host 'Origen local de Metro actual, sin ruta (no la API)'
$manifest = Invoke-RestMethod -Uri "$metro/" -Headers @{
  Accept = 'application/expo+json'
  'Expo-Platform' = 'android'
}
$hostUri = $manifest.extra.expoClient.hostUri
if (-not $hostUri) { throw 'Manifest sin hostUri; no configurar un destino alternativo' }
'exp://' + $hostUri + '/--/reset'
```

Usar el mismo manifest servido al Expo Go actual. Un cambio de host/puerto exige
actualizar la base del Backend por su procedimiento autorizado; un correo viejo
no autoriza otro origen. No registrar enlaces completos ni copiarlos al portapapeles.
Este bloque no modifica configuración del Backend ni servicios.

## Seguridad y evidencia

- Solo se admite un parámetro plano con 64 caracteres hexadecimales; no se
  decodifica ni extrae de URLs anidadas. Extras, duplicados, fragments y entradas
  malformadas no entregan una credencial al formulario. Origen, puerto, esquema
  y ruta Expo deben coincidir literalmente; HTTP/HTTPS siguen rechazados.
- Cold/hot links y deduplicación usan la misma política fuera del estado de
  navegación. Se mantienen descarte, guardas ante respuestas tardías, resultado
  incierto y revalidación de sesión. Sin persistencia ni cambios de contraseña,
  UI, contratos REST o cálculos de métricas.
- 68 pruebas nuevas, 190 focales/regresión aprobadas con fronteras nativas y
  transporte simulados. Typecheck y lint de `src` y pruebas afectadas aprobados.
  Compatibilidad de código SDK58; no acredita ejecución física Expo Go ni envío
  SMTP, login real o entrega de correo. Manifest local no disponible durante la
  comprobación: no se confirma una dirección operativa ni se inicia Metro.

Referencias consultadas: [Constants SDK58](https://docs.expo.dev/versions/v58.0.0/sdk/constants/)
y [deep links Expo Go](https://docs.expo.dev/linking/into-your-app/).
