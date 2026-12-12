const PREFIX = "sankey-yoy.";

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

export function clearAppStorage(): boolean {
  const storage = tabStorage();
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
