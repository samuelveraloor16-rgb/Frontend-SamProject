# RF07 — Miembros del espacio (móvil)

## Corrección autorizada vigente — personal y equipo (11/12/2026)

La exclusión histórica por `esPersonal` se retira **solo de quitar/salir**:
ADMIN puede quitar otro MIEMBRO; MIEMBRO sale voluntariamente; ADMIN sale o
se autodegrada con `meta.totalAdministradores >= 2`. Con uno o conteo desconocido
se bloquea prudentemente; Backend revalida siempre. Otro ADMIN exige cambiar
primero su rol a MIEMBRO. No hay privilegio de creador, propietario o antigüedad,
ni reingreso automático tras salir del personal.

`MiembrosEspacioSection` elimina el campo `actual.personal`, los guards de
apertura/confirmación y las condiciones de tipo en CTA quitar, instrucción para
otro ADMIN, CTA salir y aviso de último ADMIN. Se elimina el mensaje de ccbc602
y la atribución falsa del error400 a espacios personales en `mensajeMiembros`.
Pantallas/hooks no tenían exclusión adicional para estas acciones; no se tocan.
Se conservan diferencias de personal/equipo ajenas, endpoints/payloads/roles,
conteo global del Backend, confirmaciones, bloqueo síncrono, permisos y guardas
de sesión/generación/foco. No rediseño ni dependencias nuevas.

Salida usa exactamente el flujo previo de equipo: reset a Principal/Inicio,
purga privada de la misma sesión y reconsulta del listado. Incluso con cero
espacios visibles Inicio sigue disponible y tarea rápida queda deshabilitada;
sin consultar el espacio revocado ni restaurarlo automáticamente.

Pruebas focales: **55/55 PASS** en `rf07-miembros-espacio.test.cjs` (39 anteriores
con dos expectativas actualizadas +16 nuevas). Matriz personal/equipo: CTA y
DELETE confirmado, cancelar sin API, MIEMBRO sin acciones sobre otros, salida
ADMIN con dos y bloqueo con uno/desconocido/cambio durante confirmación,
degradación previa, autodegradación, sesión antigua y refresco por foco. Prueba
adicional une salida personal, QueryObserver real con listado vacío e Inicio
instrumentado. Sin renderer nativo ni API/SQL reales. Las primeras dos
expectativas nuevas de autodegradación se corrigieron para incluir el callback
vigente de revocación; no se cambió la lógica para acomodar pruebas.
`npm run typecheck` y `eslint src`: PASS. Evidencia local ignored:
`.artifacts/rf07-ambos-tipos/`. QA API/PostgreSQL corresponde al agente Backend;
no se repite aquí. RF07 continúa abierto a aprobación física Android.

Metro8196 conservado sin reinicio: manifest/bundle/map200 SDK58 y fuentes de
los dos módulos productivos iguales al sourcemap servido; QR PNG previo intacto
para `exp://192.168.11.112:8081` en
`.artifacts/metro-20261211/expo-go-192.168.11.112.png`. Bundle Android
11.483.017 bytes, SHA256
`fdcf211b6be5c87d9c0d864c3f18e87424fe2e030edc6e120dd2af8c7330e83b`.
Esto no acredita bundle cargado en teléfono físico. Backend4288/PG10668 no
reiniciados por Frontend; ningún envío externo ni modificación de datos.

Pendientes intactos: proveedor de correo, avisos de dispositivo/correo,
recordatorios y fallo previo RF21 por fixture sin headers (no modificado ni
reejecutado). Calendario, preferencias, IA, Backend/PG y datos ajenos intactos.

## Historia de la entrega inicial (restricción personal superada arriba)

## Recuperación y alcance

Recuperación tras interrupción por créditos: Frontend estaba limpio en `2a1d3c2`,
sin implementación, pruebas, procesos de build/test ni commit RF07 parciales.
Se conserva ese trabajo previo de invitaciones y fechas. No se reinicia desde
cero el proyecto ni se repiten las pruebas Backend.

Contrato vigente de integración:
`Backend-SamProject/docs/MIEMBROS_ESPACIO_RF07.md` (Backend `df549ec`).
El contrato raíz mantiene descripciones históricas; trasladar sus precedencias
es responsabilidad del orquestador. No se editó aquí.

## Implementado

- Sección **Miembros** dentro de cada espacio: nombre, correo, rol y marca «tú».
  GET real paginado de 20 filas, avance manual, total literal del servidor,
  actualización y estados de carga/error. Nunca usa invitaciones como membresías.
- Administrador acreditado: invitar desde esa sección mediante el mismo
  `InvitarModal`, cambiar rol y quitar miembros. El cuerpo del formulario previo,
  cierre, limpieza, toast «Invitación enviada correctamente» y manejo de errores
  no se modificaron. No se agregan miembros a proyectos ni se asignan tareas.
- Miembro: directorio y salida propia, sin controles administrativos. La
  exclusión personal inicial fue retirada en la corrección vigente. Backend reautoriza cada operación; ocultar controles
  no es una barrera de seguridad.
- Confirmación explícita para roles, eliminación y salida. Cancelar no envía
  solicitudes. Cerrojo síncrono y botones bloqueados durante escrituras; sin
  reintentos automáticos. Mensajes sanitizados 400/401/403/404/409/429/red.
- Último administrador: decide exclusivamente Backend, incluyendo el único
  administrador. No cuenta administradores de páginas parciales. Un 409 no
  navega ni simula una baja.
- Autodegradación oculta controles administrativos inmediatamente y revalida
  directorio/detalle/listas. La acción de actualizar el espacio permite acreditar
  de nuevo el rol. Un 403 también revoca la autoridad visual previa.
- Salida/autobaja confirmada: vuelve a Inicio con reset de navegación, sin
  conservar el espacio revocado en la pila. Cancela/purga cachés privadas
  conservadoramente dentro de la misma sesión (también descendientes cuyas claves
  no tienen espacioId); otros espacios se recargan al abrirlos. Restablece las
  listas activas de espacios para consultar totales reales. No cambia perfil.
- Directorio ligado a usuario + generación + versión de token. Los callbacks
  comprueban sesión antes/después de cada espera; los de una sesión vieja no
  navegan, anuncian ni invalidan datos de la cuenta nueva. Desenfoque/desmontaje
  impiden navegación/anuncios tardíos; una escritura ya enviada no se cancela en
  el servidor y conserva invalidación de su misma sesión.

## Diseño y verificación

Skill `frontend-design` y contexto obligatorio consultados; `DESIGN.md` no existe
en la ubicación indicada. Se conserva Logo, paleta institucional, Georgia en
títulos y componentes/patrón visual móvil existentes, sin rediseño/dependencias.
Acciones con etiqueta accesible, zona mínima 48dp, texto desplazable en el
contenedor existente y confirmación modal. No se calculan métricas.

- **25 pruebas nuevas RF07 PASS**: API/queries/handlers originales instrumentados,
  QueryClient y QueryObserver reales; paginación, permisos, conflicto409 en las
  tres acciones, autodegradación, cancelación, duplicados, salida, cachés y
  generaciones de sesión. Mocks solo dentro de pruebas; sin datos demo en app.
- **13 regresiones focales PASS** tras mover el acceso al formulario: 11 de
  invitaciones (cierre, limpieza, errores, duplicados, callbacks tardíos y roles)
  y 2 de permisos/renombrado de EspacioScreen. Adaptados únicamente los límites
  del harness de las dos suites existentes al componente extraído.
- `npm run typecheck`, `npx eslint src`: PASS. Diff-check y bundle servido se
  registran en evidencia local ignored `.artifacts/rf07-miembros/`.
- Se reutiliza evidencia previa de 190 pruebas móviles del corte `2a1d3c2`,
  sin ejecutar su suite completa de nuevo; los 13 casos anteriores son regresión
  de esta entrega, no pruebas nuevas adicionales. Tampoco se repiten las
  60 Jest / 15 SQL / 46 solicitudes HTTP de Backend.

## Límites

No constituye QA físico nuevo. La aprobación Android de **invitaciones** ya
registrada se conserva, sin extenderla a RF07. Pendiente prueba Android real con
varios usuarios: cambios de rol cruzados, baja/salida, cancelaciones, teclado,
TalkBack/texto grande y recuperación de red. Sin nueva prueba iOS, inferencias
IA, SQL, cuentas ni mutaciones reales. Backend/AdminWeb/PG y documentos de
orquestación/diseño intactos. Commit local selectivo, sin push.
