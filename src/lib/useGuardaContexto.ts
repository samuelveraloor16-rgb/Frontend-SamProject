import { useCallback, useLayoutEffect, useState } from 'react';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import { crearGuardaContexto, type GuardaContexto } from './accionesProyecto';

/**
 * Vigencia de una operación asíncrona respecto de su pantalla y su contexto.
 *
 * Un callback tardío (crear/guardar/eliminar) solo puede navegar, anunciar o
 * cambiar estado si la pantalla sigue montada, sigue enfocada y su clave de
 * contexto no cambió. La invalidación de caché se ejecuta siempre: el backend
 * ya aplicó la escritura y no se promete cancelarla.
 *
 * `clave` identifica el proyecto/espacio. El llamador guarda `capturar()` en
 * las variables de la mutación al enviar: salir y volver no revive esa captura.
 */
export function useGuardaContexto(clave: string): GuardaContexto {
  const [guarda] = useState(() => crearGuardaContexto(clave));
  const navigation = useNavigation();

  useLayoutEffect(() => {
    guarda.cambiarContexto(clave);
  }, [guarda, clave]);

  useLayoutEffect(() => {
    guarda.alMontar();
    return () => guarda.alDesmontar();
  }, [guarda]);

  useFocusEffect(
    useCallback(() => {
      guarda.alEnfocar();
      return () => guarda.alDesenfocar();
    }, [guarda]),
  );

  return {
    ...guarda,
    capturar: () => {
      const vigente = guarda.capturar();
      return () => navigation.isFocused() && vigente();
    },
  };
}
