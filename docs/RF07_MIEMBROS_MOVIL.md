# RF07 — Miembros del espacio (móvil)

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
- Miembro: directorio y salida propia, sin controles administrativos. Personal:
  no ofrece quitar/salir. El Backend reautoriza cada operación; ocultar controles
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
