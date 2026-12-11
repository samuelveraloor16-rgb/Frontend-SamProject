import { Text, View } from 'react-native';
import type { Proyecto } from '../api/types';
import { formatFechaHora } from '../lib/fechas';

/** Solo datos autorizados del GET proyecto; no consulta ni deduce miembros del espacio. */
export function FichaProyecto({ proyecto }: { proyecto: Proyecto }) {
  return <View className="mb-4 rounded-xl border border-secondary bg-white px-4 py-4">
    <Text accessibilityRole="header" className="text-[16px] font-semibold text-primary">{proyecto.nombre}</Text>
    <Text className="mt-2 text-text">{proyecto.descripcion || 'Sin descripción'}</Text>
    <Text className="mt-2 text-text">Inicio: {proyecto.fechaInicio ? formatFechaHora(proyecto.fechaInicio) : 'Sin fecha'}</Text>
    <Text className="mt-1 text-text">Fin: {proyecto.fechaFin ? formatFechaHora(proyecto.fechaFin) : 'Sin fecha'}</Text>
    <Text className="mt-3 font-semibold text-text">Miembros del proyecto</Text>
    {proyecto.miembros.length ? proyecto.miembros.map(m => <Text key={m.id} className="mt-1 text-text">{m.nombre}</Text>) : <Text className="mt-1 text-text">Sin miembros en el proyecto</Text>}
  </View>;
}
