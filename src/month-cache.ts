import { browserStorage } from "./browser-storage";
import type { Category } from "./data";
import type { TabCache } from "./session-cache";

const PREFIX = "sankey-yoy.month.";
const HOUR = 60 * 60 * 1000;
const TWO_DAYS = 48 * HOUR;

export type CachedMonth = {
  month: string;
  activity: [string, number][];
  historical: Category[];
};

type Entry = {
  owner: string;
  expiresAt: number;
  recent: boolean;
  value: CachedMonth;
};

function isRecent(id: string, calendar: Date) {
  const age =
    (calendar.getFullYear() - Number(id.slice(0, 4))) * 12 +
    calendar.getMonth() + 1 - Number(id.slice(5, 7));
  return age === 0 || age === 1;
}

function fresh(entry: Entry, now: number) {
  return (
    typeof entry?.owner === "string" &&
    typeof entry.recent === "boolean" &&
    Number.isFinite(entry.expiresAt) &&
    entry.expiresAt > now &&
    entry.expiresAt <= now + (entry.recent ? HOUR : TWO_DAYS)
  );
}

function readEntry(storage: Storage, key: string): Entry | null {
  const raw = storage.getItem(key);
  if (!raw) return null;
  try {
    const entry = JSON.parse(raw);
    if (
      fresh(entry, Date.now()) &&
      entry.owner &&
      PREFIX + entry.value?.month === key
    ) return entry;
  } catch {
    // Drop damaged records just like expired ones.
  }
  storage.removeItem(key);
  return null;
}

// Browsers can't run cleanup while the site is closed. Prune on return and
// before opening a different account, plan or revision. Never extend on read.
export function pruneMonths(owner?: string): boolean {
  const storage = browserStorage();
  if (!storage) return false;
  let found = false;
  try {
    for (let i = storage.length - 1; i >= 0; i--) {
      const key = storage.key(i);
      if (!key?.startsWith(PREFIX)) continue;
      const entry = readEntry(storage, key);
      if (!entry) continue;
      if (owner !== undefined && entry.owner !== owner) storage.removeItem(key);
      else found = true;
    }
  } catch {
    // Leave the clear-data control available if the browser blocks inspection.
    return true;
  }
  return found;
}

export class MonthCache {
  private storage = browserStorage();

  constructor(
    private tab: TabCache,
    private owner: string,
    private calendar: Date,
    private renew: boolean,
  ) {
    if (!this.storage) tab.available = false;
  }

  read(id: string): CachedMonth | null {
    let entry: Entry | null = null;
    if (this.storage && this.owner) {
      try {
        entry = readEntry(this.storage, PREFIX + id);
      } catch {
        this.tab.available = false;
      }
    }
    if (!entry || entry.owner !== this.owner)
      entry = this.tab.read<Entry>("plan.month." + id);
    if (!entry || entry.owner !== this.owner || !fresh(entry, Date.now()))
      return null;
    if (!entry.recent && isRecent(id, this.calendar)) return null;
    // A month fetched under the one-hour rule must expire even if the
    // calendar rolls over before the next login.
    if (this.renew && !entry.recent)
      this.save(id, { ...entry, expiresAt: Date.now() + TWO_DAYS });
    return entry.value;
  }

  write(value: CachedMonth) {
    const recent = isRecent(value.month, this.calendar);
    this.save(value.month, {
      owner: this.owner,
      expiresAt: Date.now() + (recent ? HOUR : TWO_DAYS),
      recent,
      value,
    });
  }

  private save(id: string, entry: Entry) {
    if (this.storage && this.owner) {
      try {
        this.storage.setItem(PREFIX + id, JSON.stringify(entry));
        return;
      } catch {
        this.tab.available = false;
        try {
          this.storage.removeItem(PREFIX + id);
        } catch {
          // Browser storage is blocked. Fall back to the current tab.
        }
      }
    }
    this.tab.write("plan.month." + id, entry);
  }
}
