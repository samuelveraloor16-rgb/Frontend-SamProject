# RF-20 Android — Development Build

## Estado preparado

- El cliente reutiliza la implementación RF-20 existente; no se modificó su lógica de permisos, token, registro, recepción ni navegación.
- Expo Go se conserva con `npm start`, pero Android Expo Go SDK 58 no recibe push remoto. El Development Build se inicia con `npm run start:dev-client`.
- El perfil EAS `development` genera un development client de distribución interna. No se configuraron perfiles de tienda ni se ejecutó un build cloud.
- Identificador Android estable: `com.samproject.mobile`. Debe coincidir exactamente con la aplicación Android que se cree en Firebase.
- `expo-notifications` conserva el canal `default`, color institucional `#245B4A`, notificaciones remotas habilitadas y tareas remotas en segundo plano deshabilitadas.
- No existe `projectId` inventado. La configuración pública funciona sin él para Expo Go; un Development Build falla con un mensaje explícito mientras falte `EXPO_PUBLIC_EAS_PROJECT_ID`.

## Intervención manual necesaria

No envíes credenciales ni archivos JSON por chat y no los agregues a Git.

1. **EAS:** inicia sesión localmente con `npx eas-cli@latest login`, vincula o crea el proyecto con `npx eas-cli@latest init` y configura su UUID real como `EXPO_PUBLIC_EAS_PROJECT_ID` en el entorno `development` de EAS.
2. **Firebase:** crea o selecciona el proyecto y registra una aplicación Android con el package exacto `com.samproject.mobile`.
3. **Archivo cliente de Firebase:** descarga `google-services.json`. Es configuración cliente, no una cuenta de servicio. Consérvalo fuera de Git y cárgalo como variable de archivo de EAS para el entorno `development`, expuesta durante el build como `GOOGLE_SERVICES_JSON`.
4. **Credencial de envío FCM v1:** genera o selecciona en Google Cloud/Firebase una cuenta de servicio con el permiso oficial de FCM y sube ese JSON directamente mediante `npx eas-cli@latest credentials` o el panel de credenciales de Expo. Este JSON es secreto y es distinto de `google-services.json`; nunca se referencia desde `app.config.js` ni se guarda en el repositorio.
5. **Build:** ejecuta `npm run build:android:development`. No requiere publicar en Google Play ni contratar un plan. Al terminar, instala el APK interno en el Android reservado para la validación física.
6. **Validación física posterior:** abre el Development Build, conecta con `npm run start:dev-client` y valida recepción con la app en primer plano, segundo plano y cerrada. Esta prueba queda reservada para la sesión general.

## Límites

- Esta preparación cubre Android. No configura APNs, build iOS, tiendas ni producción.
- La recepción física y la activación operativa de credenciales/flags del servidor no quedan acreditadas por la validación estática local.
- `google-services.json`, cuentas de servicio, `GoogleService-Info.plist`, claves `.p8` y demás credenciales están excluidos por `.gitignore`.
