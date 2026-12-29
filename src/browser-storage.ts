const PREFIX = "sankey-yoy.";
export const DISCONNECT_KEY = PREFIX + "disconnect";
export const ACCOUNT_KEY = PREFIX + "account";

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

// Notify other dashboards without keeping a separate account record.
export function notifyTabs(key: string, value: string): boolean {
  const storage = browserStorage();
  if (!storage) return false;
  try {
    storage.setItem(key, value);
    storage.removeItem(key);
    return true;
  } catch {
    return false;
  }
}

export function disconnectBrowser(): boolean {
  const tabCleared = clearAppStorage();
  const storage = browserStorage();
  if (!storage || !clearAppStorage(storage)) return false;
  return notifyTabs(DISCONNECT_KEY, "1") && tabCleared;
}
