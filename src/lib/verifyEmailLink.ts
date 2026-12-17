/** Clasifica únicamente la ruta pública RF-21. No decodifica ni conserva la URL. */
export function parseVerifyEmailLink(url: string): { token: string | null } | null {
  if (!/^samproject:\/\/verify-email(?:[/?#]|$)/i.test(url)) return null;
  const match = /^samproject:\/\/verify-email\?token=([a-f0-9]{64})$/.exec(url);
  return { token: match?.[0] === url ? match[1] : null };
}

export type VerifyEmailLinkState = { id: number; token: string | null };

function fingerprint(token: string): string {
  let a = 0x811c9dc5;
  let b = 0x9e3779b9;
  for (let i = 0; i < token.length; i++) {
    const code = token.charCodeAt(i);
    a = Math.imul(a ^ code, 0x01000193) >>> 0;
    b = Math.imul(b ^ code, 0x85ebca6b) >>> 0;
  }
  return `${a.toString(16)}:${b.toString(16)}`;
}

/** El token vive solo hasta consume(); luego queda únicamente una huella efímera. */
export class VerifyEmailLinkCoordinator {
  private serial = 0;
  private current: VerifyEmailLinkState | null = null;
  private consumed = new Set<string>();

  receive(url: string): VerifyEmailLinkState | null {
    const parsed = parseVerifyEmailLink(url);
    if (!parsed) return this.current;
    if (parsed.token && this.consumed.has(fingerprint(parsed.token))) return this.current;
    if (parsed.token !== null && this.current?.token === parsed.token) return this.current;
    this.current = { id: ++this.serial, token: parsed.token };
    return this.current;
  }

  consume(id: number): string | null {
    if (this.current?.id !== id || !this.current.token) return null;
    const token = this.current.token;
    this.consumed.add(fingerprint(token));
    this.current = { id, token: null };
    return token;
  }

  close(id: number): VerifyEmailLinkState | null {
    if (this.current?.id === id) this.current = null;
    return this.current;
  }
}
