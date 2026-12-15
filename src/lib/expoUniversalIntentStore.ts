import * as SecureStore from 'expo-secure-store';
import { UniversalIntentStore } from './UniversalIntentStore';

const KEY = 'samproject.asistenteUniversal.pendiente.v1';
const CHECKPOINT = 'samproject.asistenteUniversal.conversacion.v1';
const options = { keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY };
async function available() { if (!await SecureStore.isAvailableAsync()) throw new Error('Almacenamiento seguro no disponible.'); }

/** Única cola por proceso; el valor nunca incluye JWT, y no se borra una intención incierta al cerrar sesión. */
export const universalIntentStore = new UniversalIntentStore({
  get: async () => { await available(); return SecureStore.getItemAsync(KEY, options); },
  set: async value => { await available(); await SecureStore.setItemAsync(KEY, value, options); },
  remove: async () => { await available(); await SecureStore.deleteItemAsync(KEY, options); },
  getCheckpoint: async () => { await available(); return SecureStore.getItemAsync(CHECKPOINT, options); },
  setCheckpoint: async value => { await available(); await SecureStore.setItemAsync(CHECKPOINT, value, options); },
  removeCheckpoint: async () => { await available(); await SecureStore.deleteItemAsync(CHECKPOINT, options); },
});
