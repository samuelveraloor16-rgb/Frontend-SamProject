import type { Proyecto } from '../api/types';
import type { ActualizarProyectoInput } from '../api/proyectos';
import { entradaAIso, isoAEntrada } from './fechaEntrada';

export type BorradorProyecto = { nombre: string; descripcion: string; fechaInicio: string; fechaFin: string };

export function borradorProyecto(p: Proyecto): BorradorProyecto {
  return { nombre: p.nombre, descripcion: p.descripcion ?? '', fechaInicio: p.fechaInicio ? isoAEntrada(p.fechaInicio) : '', fechaFin: p.fechaFin ? isoAEntrada(p.fechaFin) : '' };
}

export function cambiosProyecto(p: Proyecto, b: BorradorProyecto): { cambios: ActualizarProyectoInput; error: string | null } {
  const original = borradorProyecto(p);
  const cambios: ActualizarProyectoInput = {};
  const nombre = b.nombre.trim();
  if (!nombre || nombre.length > 120) return { cambios, error: 'El nombre es obligatorio y admite hasta 120 caracteres.' };
  if (b.descripcion.length > 2000) return { cambios, error: 'La descripción admite hasta 2000 caracteres.' };
  if (nombre !== p.nombre) cambios.nombre = nombre;
  if (b.descripcion !== original.descripcion) cambios.descripcion = b.descripcion.trim() || null;
  for (const campo of ['fechaInicio', 'fechaFin'] as const) {
    const valor = b[campo].trim();
    if (valor !== original[campo]) {
      const fecha = valor ? entradaAIso(valor) : null;
      if (valor && !fecha) return { cambios: {}, error: 'Usa fechas válidas en formato AAAA-MM-DD.' };
      cambios[campo] = fecha;
    }
  }
  const inicio = cambios.fechaInicio === undefined ? p.fechaInicio : cambios.fechaInicio;
  const fin = cambios.fechaFin === undefined ? p.fechaFin : cambios.fechaFin;
  if (inicio && fin && Date.parse(fin) < Date.parse(inicio)) return { cambios: {}, error: 'La fecha de fin no puede ser anterior al inicio.' };
  return { cambios, error: null };
}
