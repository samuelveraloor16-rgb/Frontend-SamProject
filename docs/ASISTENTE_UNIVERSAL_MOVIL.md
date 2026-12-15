# Asistente universal móvil

El cliente ofrece una conversación compartida desde Inicio, Mi día, Espacio, Proyecto y Tarea. Los accesos contextuales se ocultan cuando el espacio desactiva el asistente; la autorización definitiva corresponde al servidor. La respuesta, alcance y cifras se presentan literalmente. El consumo y su ventana por zona provienen del servidor; el cliente no calcula saldos ni métricas.

Cada intención usa una clave UUID y conserva la carga exacta para recuperar resultados inciertos. Los reintentos son explícitos y reutilizan la clave. La aplicación conserva una referencia local mínima y reautoriza el historial al recuperarlo. Un error de almacenamiento o de acceso impide continuar de forma insegura.

Las consultas locales no solicitan ni aceptan consentimiento remoto. Los controles de privacidad y el aviso remoto histórico se encuentran en Configuración del asistente; el aviso conservado identifica su referencia antigua a UTC y la interfaz distingue la ventana actual del servidor.

RF-24 a RF-28: la implementación cliente presenta las entradas, respuestas, historial y avisos proporcionados por la API; el cálculo y la política de acceso siguen siendo responsabilidad del backend. Las pruebas focales usan dobles, no certifican comprensión general de lenguaje natural ni el comportamiento nativo de un dispositivo. La matriz de migración de pruebas está en `tests/UNIVERSAL_PARIDAD.md`.

El contrato universal corresponde a la fuente backend `c36983b` y no estaba desplegado al validar este cliente. Por tanto, la compatibilidad operativa y la igualdad E2E entre panel móvil, asistente y otros clientes no están acreditadas. El backend nuevo exige cabecera idempotente también en la ruta histórica; clientes anteriores sin ella reciben 400. La transición operativa y la migración del servidor son etapas separadas, no ejecutadas aquí.
