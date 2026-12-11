/**
 * Geometría del bloque semanal de CalendarioScreen (RF-18).
 *
 * `WeekCalendar` de react-native-calendars monta un `InfiniteList` sobre
 * `RecyclerListView`. Ese `ScrollView` recibe el estilo base de React Native
 * (`flexShrink: 1`) y la altura de una sola fila; `CalendarProvider`, a su vez,
 * envuelve el calendario en un `View` con `flex: 1` (base 0). Cuando el
 * contenedor que ve el calendario no tiene altura definida, el `flex: 1` no
 * recibe espacio, el `ScrollView` se encoge de 56 a 0 y `RecyclerListView`
 * lanza «RecyclerListView needs to have a bounded size».
 *
 * Por eso la vista semanal usa una altura fija (calculada aquí a partir de las
 * medidas que sí controlamos) y se la comunica a `WeekCalendar` con
 * `calendarHeight`; el ancho medido de la tarjeta se pasa con `calendarWidth`
 * para que las páginas de la semana midan lo mismo que el hueco visible.
 * La vista mensual no usa estas medidas: es una rejilla sin altura forzada.
 */

/** Cabecera con las iniciales (L M X J V S D): margen superior 12, texto 12px y margen inferior -2. */
export const ALTO_CABECERA_DIAS = 28;
/** Relleno inferior que `WeekCalendar` agrega alrededor del bloque. */
export const RELLENO_INFERIOR = 6;
/** Una fila de días: base de 32 + márgenes 7/7 + puntos de marcado. */
export const ALTO_FILA_DIAS = 56;
/** Espacio horizontal de la pantalla (px-4) y borde de la tarjeta. */
export const MARGEN_HORIZONTAL = 16;
export const BORDE_TARJETA = 1;

/** Altura acotada del bloque semanal: cabecera + una fila de semana + relleno. */
export function altoBloqueSemanal(): number {
  return ALTO_CABECERA_DIAS + RELLENO_INFERIOR + ALTO_FILA_DIAS;
}

/**
 * Ancho del bloque semanal a partir del ancho de la ventana (rotación incluida).
 * Devuelve 0 si el resultado no es un número positivo utilizable: en ese caso
 * `WeekCalendar` sigue usando su ancho por defecto en vez de uno inválido.
 */
export function anchoBloqueSemanal(anchoVentana: number): number {
  if (!Number.isFinite(anchoVentana)) return 0;
  const ancho = Math.round(anchoVentana - MARGEN_HORIZONTAL * 2 - BORDE_TARJETA * 2);
  return ancho > 0 ? ancho : 0;
}
