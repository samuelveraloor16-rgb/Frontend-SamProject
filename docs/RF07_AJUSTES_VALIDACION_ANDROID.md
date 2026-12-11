# Ajustes tras validación física — RF07 y contraseñas

**Precedencia 11/12/2026:** quitar/salir usa las mismas reglas en personal y
equipo, sin privilegio de propietario ni reingreso automático. ADMIN quita otro
MIEMBRO; otro ADMIN requiere degradación previa; último ADMIN protegido por
conteo global y servidor. Evidencia vigente y 55 pruebas focales:
`RF07_MIEMBROS_MOVIL.md`. Las condiciones por tipo descritas abajo son historia.

Continuación autorizada de RF07, no nueva etapa. No se certifica cierre ni una
nueva validación física del renderer. Se conserva como historia la entrega
`6c3683b` y su informe `RF07_MIEMBROS_MOVIL.md`.

## Contraseñas (commit separado)

`9c0e51a`: `FormField` incorpora ojo independiente por instancia, oculto al
abrir, conserva valor/entrada/ref/foco y callbacks, no envía formularios. Iconos
Ionicons existentes, etiquetas Mostrar/Ocultar por campo y área48dp. Se aplica a
los ocho campos reales encontrados: Login1, Registro2, Cambio en Perfil3 y Reset2.
No cambian pantallas de autenticación, reglas, llamadas API ni dependencias.
Ocho pruebas focales, typecheck y lint del componente PASS.

## Pantalla Miembros

- El detalle de espacio presenta únicamente la entrada **Miembros**, icono y
  total de miembros ya obtenido del servidor. No solicita ni renderiza directorio
  inline; no mezcla el conteo con los miembros de proyectos.
- Pantalla autenticada `MiembrosEspacio`: header/Volver institucional, espacio
  elegido, directorio paginado20, refresco de permisos y formulario invitación.
  El formulario anterior se extrajo a `InvitarMiembroModal.tsx` manteniendo su
  función sin cambios, incluidos toast, cierre, limpieza, errores y guardas.
- **Eliminar miembro** aparece explícito en su propia fila/área48dp, con borde y
  color destructivo legible, solo para administrador sobre **otra** persona en
  espacio de equipo. Confirmación nombra la persona; cancelar no solicita DELETE.
  Se elimina la opción de autoeliminar. **Abandonar espacio** es otra acción.
- Se conservan las guardas de usuario/generation/tokenVersion/foco,409 sin
  reintentos ni bajas simuladas, refresco tras204 y salida a Inicio con purga de
  cachés de su misma sesión; sin efectos tardíos sobre otra cuenta.

## Diagnóstico del botón no visto

En `6c3683b` la condición era `esAdmin && !espacio.esPersonal`, dentro de cada fila
de la página actual. `esAdmin` exigía detalle acreditado después del montaje,
sin consulta en curso y sin denegación local. El texto era «Eliminar del espacio»
en la misma agrupación de acciones que cambiar rol; también se ofrecía en la fila
propia. Ahora se distingue claramente eliminación de terceros de abandono.

Las pruebas reproducen la ausencia por MIEMBRO, espacio personal, rol no
acreditado/error y fila fuera de la página; acreditan presencia explícita para
ADMIN sobre otro miembro de equipo. **No se atribuye el caso físico concreto a
una causa no observada**: no se usó su cuenta/dispositivo, por lo que no se puede
afirmar si fue permiso, contexto personal, paginación, scroll o renderizado.

## Coordinación de conteo — resuelta tras Backend6851a0e

La ausencia del campo en `f7b8292` fue un bloqueo histórico de `262fe80`, ya
resuelto. Backend `6851a0e`, desplegado en worker2980, añade el dato autorizado
**`meta.totalAdministradores: entero >=0`** al GET existente: todo el espacio,
mismo snapshot SQL que autorización/datos/totales, también en páginas vacías.
No cambia rutas ni permisos; `meta.total` sigue siendo el total de miembros.

Frontend tipa ese DTO y conecta directamente el metadato de la consulta del
directorio a la guarda existente; se retira la entrada interna sin conexión.
Con1 mantiene «Cambiar a miembro» visible pero bloqueado y explica primero asignar
otro administrador; con2 o más habilita autodegradación y abandono ADMIN, sin
contar filas ni páginas. Un409 por carrera sigue siendo autoridad del servidor:
mensaje y refresco, sin reintento ni baja simulada. Con dato desconocido/inválido,
error o lectura en curso, la guarda falla cerrada y no solicita la mutación.
Invitar, promover miembros ordinarios, eliminar otros miembros ordinarios y
abandono MIEMBRO no dependen de ese conteo. Backend sigue siendo la autoridad.

Integración del metadato:13 pruebas seleccionadas PASS (3 nuevas de DTO/página
vacía/lectura en curso y10 regresiones directamente afectadas). Typecheck y lint
de los tres TS productivos cambiados PASS. No se repitieron las55 pruebas previas,
ni QA/SQL Backend. Solo queda aceptación física del usuario para este ajuste.

## Evidencia y límites

Pruebas focales con dobles solo en tests y QueryClient/QueryObserver reales;
33 casos RF07 (31 y dos de pantalla añadidos después),11 regresiones de
invitaciones y3 de espacio PASS; además de las8 pruebas de ojo del primer commit.
Se adaptó el harness al import relativo del PickerModal extraído; los cinco casos
afectados por ese límite se corrigieron y pasaron. Typecheck y lint de `src` PASS.
ningún mock/demo en app, mutación real de usuarios, SQL ni inferencia IA.
Evidencia ignored en `.artifacts/rf07-ajuste-fisico/`. Sin modificaciones Backend,
AdminWeb, IA, assets, dependencias ni documentos de orquestación/diseño. Dos commits
locales separados, sin push. Pendiente aceptación Android multiusuarios, teclado,
TalkBack/texto grande y red; no se extiende la aprobación previa de invitaciones.
