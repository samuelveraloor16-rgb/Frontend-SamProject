import { analizarTexto } from './menciones';

/** Proyección de presentación: identidades permanecen canónicas sólo en memoria/API. */
export function vistaEditorMenciones(texto: string, nombres: ReadonlyMap<string, string>) {
  let visible = '', fin = 0;
  const rangos = analizarTexto(texto).menciones.map(m => {
    visible += texto.slice(fin, m.inicio);
    const inicioVisible = visible.length;
    visible += `@${nombres.get(m.id) || 'Persona'}`;
    fin = m.fin;
    return { ...m, inicioVisible, finVisible: visible.length };
  });
  visible += texto.slice(fin);
  return { visible, rangos };
}
type Vista = ReturnType<typeof vistaEditorMenciones>;
export function posicionCanonica(vista: Vista, posicion: number, extremoFinal = false): number {
  let diferencia = 0;
  for (const m of vista.rangos) {
    if (posicion < m.inicioVisible) break;
    if (posicion <= m.finVisible) return posicion === m.finVisible ? m.fin
      : posicion === m.inicioVisible ? m.inicio : extremoFinal ? m.fin : m.inicio;
    diferencia = m.fin - m.finVisible;
  }
  return posicion + diferencia;
}
export function posicionVisible(vista: Vista, posicion: number): number {
  let diferencia = 0;
  for (const m of vista.rangos) {
    if (posicion < m.inicio) break;
    if (posicion <= m.fin) return posicion === m.inicio ? m.inicioVisible : m.finVisible;
    diferencia = m.finVisible - m.fin;
  }
  return posicion + diferencia;
}
/** Editar dentro de una mención la convierte en texto, nunca adivina identidad por nombre. */
export function editarMencionesVisibles(texto: string, nombres: ReadonlyMap<string, string>, nuevo: string): string {
  const vista = vistaEditorMenciones(texto, nombres), previo = vista.visible;
  if (previo === nuevo) return texto;
  let inicio = 0, fin = previo.length, finNuevo = nuevo.length;
  while (inicio < fin && inicio < finNuevo && previo[inicio] === nuevo[inicio]) inicio++;
  while (fin > inicio && finNuevo > inicio && previo[fin - 1] === nuevo[finNuevo - 1]) { fin--; finNuevo--; }
  for (const m of vista.rangos) {
    if ((inicio < m.finVisible && fin > m.inicioVisible)
      || (inicio === fin && inicio > m.inicioVisible && inicio < m.finVisible)) {
      inicio = Math.min(inicio, m.inicioVisible); fin = Math.max(fin, m.finVisible);
    }
  }
  const fragmento = nuevo.slice(inicio, nuevo.length - (previo.length - fin));
  return texto.slice(0, posicionCanonica(vista, inicio)) + fragmento + texto.slice(posicionCanonica(vista, fin, true));
}
