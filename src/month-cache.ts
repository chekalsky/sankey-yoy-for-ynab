import { browserStorage } from "./browser-storage";
import type { Category } from "./data";
import { planScope, type TabCache } from "./session-cache";

const PREFIX = "sankey-yoy.month.";
const HOUR = 60 * 60 * 1000;
const TWO_DAYS = 48 * HOUR;
const monthKey = (owner: string, id: string) => PREFIX + owner + "." + id;

export type CachedMonth = {
  month: string;
  total?: number;
  activity: [string, number][];
  historical: Category[];
};

export type MonthSource = {
  owner: string;
  revision: string;
};

type Entry = {
  owner: string;
  revision?: string;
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
      /^[a-f0-9]{64}$/.test(entry.owner) &&
      (entry.revision === undefined || /^[a-f0-9]{64}$/.test(entry.revision)) &&
      /^\d{4}-\d{2}-01$/.test(entry.value?.month) &&
      (key === monthKey(entry.owner, entry.value.month) ||
        key === PREFIX + entry.value.month)
    ) return entry;
  } catch {
    // Drop damaged records just like expired ones.
  }
  storage.removeItem(key);
  return null;
}

// A verified catalog covers all accessible plans, including unopened ones.
// Without it, only discard expired or damaged entries.
export function pruneMonths(
  sources?: (MonthSource & { changed: boolean })[],
  login = false,
): boolean {
  const storage = browserStorage();
  if (!storage) return false;
  const plans = new Map(sources?.map((s) => [s.owner, s]));
  let found = false;
  try {
    const keys: string[] = [];
    for (let i = 0; i < storage.length; i++) {
      const key = storage.key(i);
      if (key?.startsWith(PREFIX)) keys.push(key);
    }
    const expiresAt = Date.now() + TWO_DAYS;
    for (const key of keys) {
      const entry = readEntry(storage, key);
      if (!entry) continue;
      // Older versions keyed by the revision alone. Migrate only when that
      // fingerprint still proves the account, plan and exact revision.
      if (sources && entry.revision === undefined) {
        const source = sources.find((s) => s.revision === entry.owner);
        if (source) {
          entry.owner = source.owner;
          entry.revision = source.revision;
        }
      }
      const current = plans.get(entry.owner);
      const sameRevision = current?.revision === entry.revision;
      // Refreshing one plan should not evict another plan's saved history
      // unless the catalog shows a new change since login.
      if (
        sources &&
        (!current || (!sameRevision && (entry.recent || current.changed)))
      ) {
        storage.removeItem(key);
        continue;
      }
      found = true;
      // Move old single-plan keys without extending their original lifetime.
      const target = monthKey(entry.owner, entry.value.month);
      if (target !== key) {
        storage.removeItem(key);
        if (storage.getItem(target) !== null) continue;
      }
      // The one-hour deadline sticks even across a calendar rollover.
      const extend = current && login && sameRevision && !entry.recent;
      if (target !== key || extend) {
        if (extend) entry.expiresAt = expiresAt;
        try {
          storage.setItem(target, JSON.stringify(entry));
        } catch {
          // A full browser must not prevent cleanup of other plans.
        }
      }
    }
  } catch {
    // Leave the clear-data control available if the browser blocks inspection.
    return true;
  }
  return found;
}

export class MonthCache {
  private storage = browserStorage();
  private tabPrefix: string;

  constructor(
    private tab: TabCache,
    planId: string,
    private source: MonthSource,
    private calendar: Date,
  ) {
    this.tabPrefix = planScope(planId) + "month.";
    if (!this.storage) tab.available = false;
  }

  read(id: string, total: number | undefined, refresh: boolean) {
    const { owner, revision } = this.source;
    let entry: Entry | null = null;
    if (this.storage && owner) {
      try {
        entry = readEntry(this.storage, monthKey(owner, id));
      } catch {
        this.tab.available = false;
      }
    }
    if (!entry || entry.owner !== owner)
      entry = this.tab.read<Entry>(this.tabPrefix + id);
    if (!entry || entry.owner !== owner || !fresh(entry, Date.now()))
      return null;
    if (!entry.recent && isRecent(id, this.calendar)) return null;
    const previousRevision = entry.revision !== revision;
    // Totals can disprove a match but cannot rule out recategorization.
    // Never claim an older summary has been verified against a new revision.
    if (previousRevision) {
      if (refresh || entry.recent || !entry.revision) return null;
      if (!Number.isSafeInteger(total) || total !== entry.value?.total) return null;
    } else if (entry.value?.total === undefined && Number.isSafeInteger(total)) {
      // Only backfill legacy totals from the exact same revision.
      this.save(id, { ...entry, value: { ...entry.value, total } });
    }
    return { value: entry.value, previousRevision };
  }

  write(value: CachedMonth) {
    const recent = isRecent(value.month, this.calendar);
    this.save(value.month, {
      ...this.source,
      expiresAt: Date.now() + (recent ? HOUR : TWO_DAYS),
      recent,
      value,
    });
  }

  private save(id: string, entry: Entry) {
    if (this.storage && entry.owner) {
      try {
        this.storage.setItem(monthKey(entry.owner, id), JSON.stringify(entry));
        return;
      } catch {
        this.tab.available = false;
        try {
          this.storage.removeItem(monthKey(entry.owner, id));
        } catch {
          // Browser storage is blocked. Fall back to the current tab.
        }
      }
    }
    this.tab.write(this.tabPrefix + id, entry);
  }
}
