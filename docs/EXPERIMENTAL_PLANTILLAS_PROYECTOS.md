# Experimento móvil: plantillas de proyectos

El formulario habitual permite comenzar desde cero o seleccionar una plantilla del catálogo recibido por `GET /plantillas-proyectos`. La previsualización muestra, en el orden recibido, todas las tareas de la plantilla elegida. No existe catálogo local. El POST existente incluye `plantillaId` y `plantillaVersion` juntos únicamente al elegir plantilla; las fechas y miembros del proyecto siguen el flujo habitual.

Ante 409 se vuelve a consultar el catálogo y se requiere una elección explícita antes de crear; no se reenvía la escritura. Un 404 del catálogo indica que la función aún no está disponible y permite comenzar desde cero. Si el resultado de creación es incierto, se bloquea el reenvío y se pide verificar el listado. El catálogo se aísla por sesión y espacio; la autorización sigue siendo responsabilidad del servidor.

Contrato fuente: Backend `b8b1c9c590045ea731f9908433ebc32acdd4aeee`, `docs/EXPERIMENTAL_PLANTILLAS_PROYECTOS.md`. Experimento separado del DERCAS, sin RF nuevo. Backend publicado no implica despliegue. Pruebas cliente con dobles no acreditan integración HTTP/BD ni validación en dispositivos; quedan pendientes despliegue autorizado, integración y QA física.
