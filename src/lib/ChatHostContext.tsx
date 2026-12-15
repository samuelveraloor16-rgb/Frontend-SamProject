import { createContext, useContext, useEffect, useState, useSyncExternalStore, type ReactNode } from 'react';
import { useAuth } from '../auth/AuthContext';
import { ChatHost, type ChatHostAuth } from './ChatHost';
import { randomUUID } from 'expo-crypto';
import { ChatUniversalSubmission } from './ChatSubmission';
import { universalIntentStore } from './expoUniversalIntentStore';
import { consultarUniversal, obtenerConsumoUniversal, obtenerHistorialUniversal } from '../api/asistenteUniversal';
import type { SelloSesion } from '../auth/SessionController';

const ChatHostContext = createContext<ChatHost | null>(null);
const UniversalContext = createContext<{ controller: ChatUniversalSubmission; sello: SelloSesion } | null>(null);
/** Sin UI ni efectos durante render. StrictMode setup/cleanup/setup crea un host
 * nuevo y terminaliza el anterior, incluidos sus callbacks tardíos. */
export function ChatHostProvider({ children }: { children: ReactNode }) {
  const { capturarSesion, esSesionActual, subscribeSesion, estado, usuario } = useAuth();
  const [store] = useState(() => {
    let current: ChatHost | null = null;
    const listeners = new Set<() => void>();
    return {
      getSnapshot: () => current,
      subscribe: (listener: () => void) => {
        listeners.add(listener);
        return () => { listeners.delete(listener); };
      },
      mount: (auth: ChatHostAuth) => {
        const mounted = new ChatHost(auth);
        current = mounted;
        listeners.forEach(listener => listener());
        return () => {
          mounted.dispose();
          current = null;
          listeners.forEach(listener => listener());
        };
      },
    };
  });
  const host = useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot);
  const [universalStore] = useState(() => {
    let value: { controller: ChatUniversalSubmission; sello: SelloSesion } | null = null;
    const listeners = new Set<() => void>();
    return { getSnapshot: () => value, subscribe: (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; },
      set: (next: typeof value) => { value = next; listeners.forEach(listener => listener()); } };
  });
  const universal = useSyncExternalStore(universalStore.subscribe, universalStore.getSnapshot, universalStore.getSnapshot);
  useEffect(() => {
    return store.mount({ capturarSesion, esSesionActual, subscribeSesion });
  }, [store, capturarSesion, esSesionActual, subscribeSesion]);
  useEffect(() => {
    const sello = capturarSesion();
    if (!sello || estado !== 'autenticado' || usuario?.id !== sello.usuarioId) return;
    const controller = new ChatUniversalSubmission({ vigente: () => esSesionActual(sello), usuarioId: sello.usuarioId,
      almacen: universalIntentStore, clave: () => randomUUID().toLowerCase(), enviar: consultarUniversal,
      historial: (id, signal) => obtenerHistorialUniversal(id, undefined, signal), consumo: obtenerConsumoUniversal });
    const unsubscribe = subscribeSesion(() => { if (!esSesionActual(sello)) controller.dispose(); });
    universalStore.set({ controller, sello }); void controller.iniciar();
    return () => { unsubscribe(); controller.dispose(); if (universalStore.getSnapshot()?.controller === controller) universalStore.set(null); };
  }, [estado, usuario?.id, capturarSesion, esSesionActual, subscribeSesion, universalStore]);
  const vigente = universal && esSesionActual(universal.sello) ? universal : null;
  return <ChatHostContext.Provider value={host}><UniversalContext.Provider value={vigente}>{children}</UniversalContext.Provider></ChatHostContext.Provider>;
}
/** Null antes del montaje; nunca crear un host alternativo desde un consumidor. */
export function useChatHost() { return useContext(ChatHostContext); }
export function useUniversalChat() { return useContext(UniversalContext); }
