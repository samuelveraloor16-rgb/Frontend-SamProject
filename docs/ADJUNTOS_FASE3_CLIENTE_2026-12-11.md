# Adjuntos Fase3 — cliente parcial aprovechable, NO operativo

## Alcance y matriz de límites

Adjuntos no tiene RF numerado propio; pertenece a Fase3 módulo15. Relacionado
con tareas/subtareas RF12 y cascada RF09, sin declarar cerrados esos RF por este
bloque. RF23 se conserva, con sus pruebas de descarga/temporales intactas.

| Capa | Implementado y probado | NO acreditado / pendiente |
|---|---|---|
| Consulta | GET real `/tareas/:id/adjuntos`, metadata estricta, límite20/cursor opaco, no total inventado, tarea/subtarea independiente | Backend c8048f8 parcial no desplegado; GET requiere SECRET/esquema. No consulta autenticada a API real en este bloque |
| UI | `AdjuntosSection` en detalle compartido tarea/subtarea, consulta explícita/refresco/página siguiente, pérdida foco/sesión descarta páginas; errores sin vacío falso | Solo consulta. No botones adjuntar/abrir/eliminar, ni capacidades inferidas de LISTO, rol o éxito GET |
| Upload | Transporte multipart real único `archivo`, nombre/MIME/bytes exactos, UUID por intención, snapshot inmutable, exclusión concurrente, replay manual misma clave/bytes y ventana conservadora24h, sin retry automático | Sin llamador UI. Backend POST503 pendiente multipart/scanner/storage/workers; no recepción operativa ni seguridad malware acreditadas |
| Descarga | GET contenido JWT solo header, redirect error, exige200/MIME/Content-Disposition fijo/nosniff/private-no-store/CSP/longitud exacta; streaming acotado5MiB, truncado/exceso/cancelación/error descartan bytes | Backend contenido LISTO503. No lector/compartir conectado; no se promete cancelación remota de bytes ya enviados |
| Eliminación | Transporte real DELETE adjunto, clave estable,202 ELIMINACION_PENDIENTE, sin body ni falso204; predicado autor/admin a partir metadata y rol actual externo, archivado readonly | Backend DELETE503. No UI habilitada, por tanto tampoco confirmación engañosa. Al habilitar debe confirmar **adjunto** y revalidar rol/estado, nunca borrar tarea |
| Selector nativo | `File.pickFileAsync` SDK58 ya instalado, selección única real PDF/JPEG/PNG, cancelación, lectura acotada del archivo elegido y snapshot de bytes; nunca recorre documentos ni borra original | Sin llamador UI. Módulo incluido Expo Go según docs; no se ejecutó picker físico ni se instaló módulo/dependencia |
| Temporal nativo | Descarga validada escribe bytes exactos en caché propia UUID con nombre fijo por MIME; limpieza de esa copia al abort/limpiar/error; no filename como ruta, no borrado recursivo de desconocidos | El futuro host debe abortar en logout/sesión/foco y al cancelar. No se conectó a Auth (área excluida), no limpieza de residuos tras muerte del proceso, no gestión del lifetime del visor externo: **no habilitar apertura aún** |

No endpoint capabilities ni flag cliente que active acciones; requiere acuerdo
contractual backend antes de diseñar una habilitación dinámica. Un200 del listado
no prueba scanner ni storage operativo. La consulta puede recibir404 del worker
viejo; no se comunica como lista vacía ni se afirma que ese worker devuelve503.
503 real se muestra legible con reintentar consulta, sin recarga automática.

## Archivos y decisiones

- `src/api/adjuntos.ts`: DTO allowlist sin URLs/rutas/digest, validación, listado,
  predicado de permiso (no capacidad operativa). Nombre visible texto, nunca URI.
- `src/lib/adjuntosLectura.ts`: TanStack sesión/tarea, retryfalse, GC0, scope,
  descarte de respuestas tardías, reautorización en cada request backend.
- `src/components/AdjuntosSection.tsx`, `src/screens/TareaDetalleScreen.tsx`:
  reutilizan controles institucionales existentes, español y colores de marca.
  Sin rediseño/animaciones/tipografía nueva ni duplicar logo dentro del detalle.
  DESIGN.md no existe en la ruta indicada. Skill frontend-design cargada antes.
- `src/api/adjuntosTransferencia.ts`: utilidades futuras reales, no fixtures
  productivos. Credencial capturada explícita y guardas antes/después; no invalida
  Auth global por una respuesta tardía. Quien lo integre debe resolver401 vigente
  con la frontera Auth existente. Intención ligada al primer contexto; no se
  permite reusar sus bytes/clave en otra sesión/credencial.
- `src/lib/expoAdjuntos.ts`: utiliza File/Directory/Paths/uuid existentes igual
  que RF23, pero namespace separado: reutilizar su almacén limitado a1MiB o sus
  siete días de retención de archivos ofrecidos sería incorrecto para adjuntos
  hasta5MiB/visor no integrado. No se cambió política ni código RF23.
- Tests nuevos `tests/adjuntos-fase3.test.cjs`; fixture de componentes del test
  RF12 ampliada únicamente para importar la sección nueva, sin relajar aserciones.

## Evidencia local

- `node --test tests/adjuntos-fase3.test.cjs tests/historial-lectura.test.cjs tests/rf23-reportes.test.cjs tests/rf23-temporales.test.cjs tests/rf12-rf13-rf09-movil.test.cjs`: **132/132 PASS**.
- `node --test tests/*.test.cjs`: **989/990**, único fallo `error429 conserva
  normalización y no cierra Auth` en `rf27-http-origin-race.test.cjs`, ya documentado
  antes de este bloque; área IA no modificada.
- `npm run typecheck`, `eslint src`, `git diff --check`: PASS (avisos LF/CRLF Git).
- `npm run lint`:11 errores en siete scripts anteriores de `.artifacts`, fuera
  de src/alcance; no se corrigieron ni se desactivaron reglas.
- Tests ejecutan cliente/transporte, FormData/streams reales sobre HTTP simulado,
  TanStack real y hosts React/native FS simulados. No prueban servidor Nest/PG,
  scanner, multipart del servidor, almacenamiento Windows ni workers durables.
- Sin datos/base real, secretos, instalaciones, cambios Backend/IA/Auth/miembros/
  calendario/cuotas/schema/servicios, despliegue ni push. No se consultó IA.

## QA general futura (NO Android ahora)

Solo tras backend aislado preparado: cliente real contra JWT/Nest/PostgreSQL QA
aislado con schemas/secret habilitados por Backend; listar permisos entre actores
y scopes/cursor, pérdida acceso y archivados. Después de resolver la capacidad
operativa contractual y lifetime/caché nativa: multipart y replay perdido, limpio
LISTO vs ANALIZANDO, download íntegro/truncado503, confirmación adjunto y eliminación
autor/admin202, selector cancelar y cambio sesión con limpieza propia, apertura
nativa y manejo de archivos externos. Toda evidencia física queda en cola general;
no aceptación ni cierre RF07/otros pendientes previos.

Referencias leídas: AGENTS raíz/cliente, DERCAS docx, adicendum1.2, contrato§16,
FASES_Y_MODULOS/ESTADO; Expo SDK58 índice y FileSystem (docs + tipos instalados),
`https://docs.expo.dev/versions/v58.0.0/sdk/filesystem/` y `llms.txt`.
