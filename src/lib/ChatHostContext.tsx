import { createContext, useContext, useEffect, useState, useSyncExternalStore, type ReactNode } from 'react';
import { useAuth } from '../auth/AuthContext';
import { ChatHost, type ChatHostAuth } from './ChatHost';

const ChatHostContext = createContext<ChatHost | null>(null);
/** Sin UI ni efectos durante render. StrictMode setup/cleanup/setup crea un host
 * nuevo y terminaliza el anterior, incluidos sus callbacks tardíos. */
export function ChatHostProvider({ children }: { children: ReactNode }) {
  const { capturarSesion, esSesionActual, subscribeSesion } = useAuth();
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
  useEffect(() => {
    return store.mount({ capturarSesion, esSesionActual, subscribeSesion });
  }, [store, capturarSesion, esSesionActual, subscribeSesion]);
  return <ChatHostContext.Provider value={host}>{children}</ChatHostContext.Provider>;
}
/** Null antes del montaje; nunca crear un host alternativo desde un consumidor. */
export function useChatHost() { return useContext(ChatHostContext); }
