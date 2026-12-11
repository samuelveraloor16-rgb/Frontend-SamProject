import { useCallback } from 'react';
import { AppState } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';

/** Solo durante el foco. Sin timer/polling: limita ráfagas de foreground a un GET/5s. */
export function useRefrescoNotificaciones(refrescar: () => void, limpiar: () => void) {
  useFocusEffect(useCallback(() => {
    let activo = true;
    let anterior = AppState.currentState;
    let ultimo = Date.now();
    refrescar();
    const sub = AppState.addEventListener('change', estado => {
      const regresa = estado === 'active' && anterior !== 'active';
      anterior = estado;
      if (activo && regresa && Date.now() - ultimo >= 5000) {
        ultimo = Date.now();
        refrescar();
      }
    });
    return () => { activo = false; sub.remove(); limpiar(); };
  }, [refrescar, limpiar]));
}
