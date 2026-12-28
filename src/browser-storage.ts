const PREFIX = "sankey-yoy.";
export const DISCONNECT_KEY = PREFIX + "disconnect";

export function browserStorage(): Storage | null {
  try {
    return localStorage;
  } catch {
    return null;
  }
}

export function tabStorage(): Storage | null {
  try {
    return sessionStorage;
  } catch {
    return null;
  }
}

export function canSaveSession(): boolean {
  try {
    const storage = tabStorage();
    if (!storage) return false;
    storage.setItem(PREFIX + "check", "1");
    storage.removeItem(PREFIX + "check");
    return true;
  } catch {
    return false;
  }
}

export function clearAppStorage(storage = tabStorage()): boolean {
  if (!storage) return false;
  try {
    for (let i = storage.length - 1; i >= 0; i--) {
      const key = storage.key(i);
      if (key?.startsWith(PREFIX)) storage.removeItem(key);
    }
    return true;
  } catch {
    return false;
  }
}

export function disconnectBrowser(): boolean {
  const tabCleared = clearAppStorage();
  const storage = browserStorage();
  if (!storage || !clearAppStorage(storage)) return false;
  try {
    // Tell other open dashboards to abort requests before they refill the cache.
    storage.setItem(DISCONNECT_KEY, "1");
    storage.removeItem(DISCONNECT_KEY);
  } catch {
    return false;
  }
  return tabCleared;
}
