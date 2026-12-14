import { useLayoutEffect, useRef, useState } from 'react';
import { AccessibilityInfo, findNodeHandle, Pressable, Text, View } from 'react-native';
import type { ComponentRef } from 'react';
import type { FrecuenciaTarea } from '../api/types';
import { frecuenciasTarea, zonaDispositivoRecurrencia, type SeleccionRecurrencia } from '../lib/recurrenciaTarea';
import { PickerModal } from './PickerModal';

/** Mismo control/hoja del formulario existente; sólo principales. */
export function RecurrenciaField({ valor, onChange, disabled, error }: {
  valor: SeleccionRecurrencia; onChange: (v: SeleccionRecurrencia) => void; disabled: boolean; error: string | null;
}) {
  const [abierto, setAbierto] = useState(false);
  const origen = useRef<ComponentRef<typeof View>>(null);
  const actual = useRef({ disabled, valor, onChange });
  useLayoutEffect(() => {
    actual.current = { disabled, valor, onChange };
    return () => { actual.current.disabled = true; };
  }, [disabled, valor, onChange]);
  const cerrar = () => {
    setAbierto(false);
    const nodo = findNodeHandle(origen.current);
    if (nodo != null) AccessibilityInfo.setAccessibilityFocus(nodo);
  };
  return <View className="mb-4">
    <Text className="mb-1.5 text-[13px] font-semibold text-text">Repetición (experimental)</Text>
    <Pressable ref={origen} accessibilityRole="button" accessibilityLabel={`Repetición: ${frecuenciasTarea[valor.frecuencia]}`}
      disabled={disabled} onPress={() => { if (!actual.current.disabled) setAbierto(true); }}
      className="min-h-[52px] justify-center rounded-xl border border-[#D5DFD8] bg-white px-4 py-3 active:bg-secondary">
      <Text className="text-[15px] text-text">{frecuenciasTarea[valor.frecuencia]}</Text>
    </Pressable>
    {valor.frecuencia !== 'NO_REPETIR' ? <Text className="mt-2 text-[13px] leading-5 text-text">Guarda la regla antes de completar la tarea. El servidor crea como máximo una siguiente; no copia subtareas.</Text> : null}
    {error ? <Text accessibilityLiveRegion="polite" className="mt-2 text-[13px] leading-5 text-[#B3261E]">{error}</Text> : null}
    <PickerModal<FrecuenciaTarea> visible={abierto && !disabled} titulo="Repetición" valor={valor.frecuencia}
      opciones={(Object.keys(frecuenciasTarea) as FrecuenciaTarea[]).map(v => ({ valor: v, etiqueta: frecuenciasTarea[v] }))}
      mostrarLimpiar={false} onCerrar={cerrar} onSeleccionar={v => {
        if (actual.current.disabled || !v || v === actual.current.valor.frecuencia) return;
        actual.current.onChange({ frecuencia: v, ...(v !== 'NO_REPETIR' ? { zonaHoraria: zonaDispositivoRecurrencia() } : {}) });
      }} />
  </View>;
}
