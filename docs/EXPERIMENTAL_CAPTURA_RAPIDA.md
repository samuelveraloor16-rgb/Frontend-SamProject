# Captura rápida — experimento móvil

Autorización específica fuera de los RF originales. No modifica DERCAS/adendum,
no crea IDs RF ni cierra requisitos. Solo código fuente: **no desplegado**.

## Contrato y alcance

No hay endpoint nuevo ni servicio de IA. Se reutiliza el POST existente
`/proyectos/:proyectoId/tareas` (`CONTRATO_API.md` §4) con el mismo cliente JWT,
las mismas validaciones y los mismos permisos del backend. Si el backend rechaza,
el error se muestra y no se presenta la tarea como creada.

- Reglas deterministas en el dispositivo: sin IA, sin modelo, sin red, sin
  probabilidad y sin dependencias nuevas. Nada de lo escrito se envía para
  interpretarlo.
- Entradas discretas en Inicio y Mi día. La tarea rápida RF-13 (Bandeja de entrada,
  dos toques) queda intacta: no comparte estas reglas ni cambia su formulario.
- La captura nunca deduce espacio, proyecto ni responsable del texto. El destino se
  elige de forma explícita y es obligatorio antes de enviar.

## Reglas admitidas

| Elemento | Reconocido | No reconocido |
|---|---|---|
| Título | Resto depurado (puntuación y conectores de fecha) | Texto ambiguo: se conserva completo |
| Fecha | «hoy», «mañana», «pasado mañana», `dd/mm`, `dd/mm/aa`, `dd/mm/aaaa`, `D de <mes>` y `D de <mes> de <aaaa>` | Fechas inválidas o ya pasadas |
| Prioridad | Solo la forma explícita «prioridad alta», «prioridad media», «prioridad baja» | Una palabra suelta como «alta» |
| Destino | — | Nunca se infiere del texto |
| Responsable | — | Nunca se asigna (la tarea queda sin responsable) |

«Mañana» precedido de «la» o «una» es uso contextual del día («por la mañana») y no
se convierte en fecha. Si el texto indica dos fechas distintas o dos prioridades
contradictorias, no se aplica ninguna y se avisa; el texto se conserva en el título.

Horizonte documentado: sin año explícito se usa el **año civil actual**. Una fecha
ya pasada no se traslada al año siguiente: se conserva el texto, se avisa y la
persona elige la fecha en la vista previa. Con año explícito, una fecha pasada
también se rechaza. Un texto que solo indicaba fecha o prioridad no se usa como
título inventado: se avisa y se pide el título.

## Fecha límite y zona horaria

La fecha elegida se envía como el **último instante del día civil** en la zona IANA
real del dispositivo, calculado como el inicio del día siguiente menos 1 ms. No hay
offsets fijos ni `UTC`/`America/Guayaquil` codificados como respaldo, y los días de
23 o 25 horas por cambio de horario se respetan:

| Día civil | Zona | `fechaLimite` |
|---|---|---|
| 2026-03-29 | `Europe/Madrid` (entra horario de verano) | `2026-03-29T21:59:59.999Z` |
| 2026-10-25 | `Europe/Madrid` (día de 25 h) | `2026-10-25T22:59:59.999Z` |
| 2026-12-14 | `America/New_York` | `2026-12-15T04:59:59.999Z` |
| 2026-12-31 | `Pacific/Kiritimati` (+14) | `2026-12-31T09:59:59.999Z` |

Si el dispositivo no ofrece una zona IANA acreditable (abreviatura, offset, motor
sin `Intl`), la pantalla lo explica y **bloquea el envío**: no se usa una zona fija
ni un desfase silencioso. Si el día siguiente no tuviera una medianoche
representable en la zona, el cálculo devuelve «sin fecha válida» y también bloquea,
sin sustituir por otra hora.

## Vista previa y envío

- Título, fecha (opcional), prioridad y destino son editables antes de guardar.
  Si se edita la vista previa y luego se cambia el texto, la edición no se pisa:
  aparece «Actualizar vista previa» y solo entonces se reemplaza.
- Espacio y proyecto se eligen; el proyecto está deshabilitado hasta que exista
  espacio. Solo se ofrecen proyectos visibles y no archivados. Una respuesta
  tardía del espacio anterior no selecciona un proyecto ni con el formulario
  bloqueado.
- La Bandeja de entrada del espacio se identifica como tal, para que la tarea
  quede ahí sin proyecto propio.
- Doble toque: una guarda sincrónica impide dos envíos en el mismo fotograma.
- Resultado incierto (red, timeout, 5xx): no se reintenta automáticamente, se
  conservan todos los campos editables y se pide comprobar el proyecto antes de
  habilitar otro intento.
- 403/404: se retira el destino denegado, se invalida el listado y se ofrecen los
  destinos que siguen disponibles. La tarea no se presenta como creada.
- `MEDIA` no viaja en el cuerpo porque es el valor por defecto del backend, igual
  que en el alta ordinaria. Nunca se envía estado ni responsable.

## Diseño acotado

Skill `frontend-design` aplicada antes de implementar. Paleta institucional:
primary `#245B4A`, secondary `#DCE9DF`, tertiary `#D5C78E`, background `#F7F8F5`,
text `#34413A`. Se reutilizan los componentes existentes (`FormField`,
`FechaLimiteField`, `PickerModal`, `PrimaryButton`, `ErrorBanner`) y la tipografía
nativa; el campo de fecha admite una nota para explicar el fin de día sin alterar
los demás formularios. Acciones con área mínima de 44, etiquetas accesibles en
español y avisos anunciados por región viva. Sin nueva marca ni rediseño.

## Evidencia y límites

Pruebas `tests/experimental-captura-rapida.test.cjs`: reglas puras con el día civil
fijado, fechas DST y al este del meridiano, payload exacto del POST, guardas de
envío, selector con hooks simulados (no renderer nativo), y regresión de Inicio,
Mi día y la tarea rápida RF-13. No constituye UI→HTTP/PostgreSQL ni QA física.
Sin backend, migraciones, datos, despliegues, AdminWeb ni documentos de
orquestación tocados.
