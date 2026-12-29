import type { Token } from "./auth";
import { tabStorage } from "./browser-storage";

const PREFIX = "sankey-yoy.cache.";
const VERSION = 1;

// TabCache already binds these keys to the current authorization.
export const planScope = (id: string) => "plan." + encodeURIComponent(id) + ":";

/** A bounded, token-specific cache that survives reloads in the same tab. */
export class TabCache {
  available = true;
  private memory = new Map<string, unknown>();

  constructor(
    private owner: string,
    private expiresAt: number,
    private storage: Storage | null = tabStorage(),
  ) {
    this.available = !!storage;
  }

  get expired() {
    return Date.now() >= this.expiresAt;
  }

  read<T>(key: string): T | null {
    if (this.expired) {
      this.clear();
      return null;
    }
    if (this.memory.has(key)) return this.memory.get(key) as T;
    if (!this.storage) return null;
    try {
      const record = JSON.parse(this.storage.getItem(PREFIX + key) || "null");
      if (!record) return null;
      if (
        record.version !== VERSION ||
        record.owner !== this.owner ||
        record.expiresAt !== this.expiresAt ||
        !Object.hasOwn(record, "value")
      ) {
        this.storage.removeItem(PREFIX + key);
        return null;
      }
      this.memory.set(key, record.value);
      return record.value as T;
    } catch {
      // A damaged record is a cache miss. Blocked storage falls back to memory.
      this.available = false;
      return null;
    }
  }

  write(key: string, value: unknown) {
    if (this.expired) return;
    this.memory.set(key, value);
    if (!this.storage) return;
    try {
      this.storage.setItem(
        PREFIX + key,
        JSON.stringify({
          version: VERSION,
          owner: this.owner,
          expiresAt: this.expiresAt,
          value,
        }),
      );
    } catch {
      this.available = false;
      try {
        // A failed update must not restore the previous value on reload.
        this.storage.removeItem(PREFIX + key);
      } catch {
        // The UI reports unavailable storage, including blocked deletion.
      }
    }
  }

  clear(scope = "") {
    for (const key of this.memory.keys())
      if (key.startsWith(scope)) this.memory.delete(key);
    if (!this.storage) return false;
    try {
      for (let i = this.storage.length - 1; i >= 0; i--) {
        const key = this.storage.key(i);
        if (key?.startsWith(PREFIX + scope)) this.storage.removeItem(key);
      }
      return true;
    } catch {
      this.available = false;
      return false;
    }
  }
}

export async function fingerprint(value: string) {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(value),
  );
  return Array.from(new Uint8Array(digest), (byte) =>
    byte.toString(16).padStart(2, "0"),
  ).join("");
}

export async function openTabCache(token: Token) {
  // Bind entries to the authorization without duplicating its bearer token.
  return new TabCache(await fingerprint(token.accessToken), token.expiresAt);
}
