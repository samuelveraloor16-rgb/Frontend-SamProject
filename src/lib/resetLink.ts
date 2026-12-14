/** Solo el manifest actual de Expo Go en desarrollo puede habilitar este destino. */
export function resolveExpoGoResetBase(context: {
  development: boolean; executionEnvironment: unknown; expoVersion: unknown; hostUri: unknown;
}): string | null {
  if (!context.development || context.executionEnvironment !== 'storeClient' ||
      typeof context.expoVersion !== 'string' || !context.expoVersion ||
      typeof context.hostUri !== 'string' || context.hostUri.length > 300) return null;
  const host = context.hostUri;
  // Autoridad canónica exclusivamente: sin credenciales, ruta, query ni normalizaciones.
  if (!/^(?:[a-z0-9.-]+|\[[a-f0-9:]+\])(?::[0-9]{1,5})?$/.test(host)) return null;
  try {
    const parsed = new URL(`http://${host}`);
    if (parsed.host !== host || parsed.pathname !== '/' || parsed.search || parsed.hash ||
        parsed.username || parsed.password) return null;
    if (!parsed.hostname.startsWith('[') && !parsed.hostname.split('.').every(
      label => /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/.test(label),
    )) return null;
    return `exp://${host}/--/reset`;
  } catch { return null; }
}

/** Clasifica sin decodificar, registrar ni persistir la URL o sus parámetros. */
export function parseResetLink(url: string, expoGoResetBase: string | null = null): { token: string | null } | null {
  if (/^samproject:\/\/reset(?:[/?#]|$)/i.test(url)) {
    const match = /^samproject:\/\/reset\?token=([a-f0-9]{64})$/i.exec(url);
    return { token: match?.[0] === url ? match[1] : null };
  }
  if (!expoGoResetBase || !url.startsWith(expoGoResetBase)) return null;
  const suffix = url.slice(expoGoResetBase.length);
  if (suffix && suffix[0] !== '?' && suffix[0] !== '#') return null;
  const match = /^\?token=([a-f0-9]{64})$/i.exec(suffix);
  return { token: match?.[0] === suffix ? match[1] : null };
}

export type ResetLinkState = { id: number; token: string | null };

/** Una pantalla antigua nunca puede borrar ni cerrar un enlace posterior. */
export class ResetLinkCoordinator {
  constructor(private readonly expoGoResetBase: string | null = null) {}
  private serial = 0;
  private current: ResetLinkState | null = null;
  private hotResetSeen = false;
  isCurrent(id: number): boolean { return this.current?.id === id; }
  receive(url: string, initial = false): ResetLinkState | null {
    const parsed = parseResetLink(url, this.expoGoResetBase);
    if (!parsed || (initial && this.hotResetSeen)) return this.current;
    if (!initial) this.hotResetSeen = true;
    if (this.current && this.current.token === parsed.token) return this.current;
    this.current = { id: ++this.serial, token: parsed.token };
    return this.current;
  }
  discard(id: number): ResetLinkState | null {
    if (this.current?.id === id) this.current = { id, token: null };
    return this.current;
  }
  close(id: number): ResetLinkState | null {
    if (this.current?.id === id) this.current = null;
    return this.current;
  }
}
