import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";
import { TabCache, openTabCache } from "./session-cache";
import { YnabSession } from "./ynab-session";
import { clearSession, readToken } from "./auth";

class MemoryStorage implements Storage {
  private entries = new Map<string, string>();
  get length() {
    return this.entries.size;
  }
  key(i: number) {
    return [...this.entries.keys()][i] ?? null;
  }
  getItem(key: string) {
    return this.entries.get(key) ?? null;
  }
  setItem(key: string, value: string) {
    this.entries.set(key, value);
  }
  removeItem(key: string) {
    this.entries.delete(key);
  }
  clear() {
    this.entries.clear();
  }
}
const dates = (year: number) =>
  Array.from(
    { length: 12 },
    (_, i) => `${year}-${String(i + 1).padStart(2, "0")}-01`,
  );
const now = new Date(2026, 11, 12, 12);
let storage: MemoryStorage,
  expiresAt: number,
  calls: string[],
  revision: string | undefined;
let failure: { id: string; status: number } | null;
let recategorized: boolean, abortMonth: (() => void) | null;
let history: string[];
let customMonthCategories: ReturnType<typeof category>[] | null;
const signal = () => new AbortController().signal;
const connection = (owner = "owner") =>
  new YnabSession("fictional-token", new TabCache(owner, expiresAt, storage));
function category(id: string) {
  return {
    id,
    name: id,
    category_group_id: "g",
    category_group_name: "Home",
    hidden: false,
    internal: false,
    deleted: false,
    activity: -(id === "Rent"
      ? recategorized
        ? 500
        : 1000
      : recategorized
        ? 1000
        : 500),
    note: "UNUSED_PRIVATE_NOTE",
    budgeted: 87654321,
    balance: 87654321,
    goal_target: 87654321,
  };
}
beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(now);
  storage = new MemoryStorage();
  expiresAt = Date.now() + 7200000;
  calls = [];
  revision = "2026-12-01T10:00:00Z";
  failure = null;
  recategorized = false;
  abortMonth = null;
  history = dates(2025);
  customMonthCategories = null;
  vi.stubGlobal("sessionStorage", storage);
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: string) => {
      const path = String(input).replace("https://api.ynab.com/v1", "");
      calls.push(path);
      const plan = (id: string) => ({
        id,
        name: id,
        first_month: "2025-01-01",
        last_month: "2026-12-01",
        last_modified_on: revision,
        currency_format: {
          iso_code: "EUR",
          decimal_digits: 2,
          example_format: "UNUSED_CURRENCY",
        },
        accounts: ["UNUSED_ACCOUNT"],
      });
      let data;
      if (path === "/plans")
        data = { plans: [plan("a"), plan("b")], default_plan: plan("a") };
      else if (path.endsWith("/categories"))
        data = {
          category_groups: [
            {
              id: "g",
              name: "Home",
              internal: false,
              deleted: false,
              note: "UNUSED_GROUP_NOTE",
              categories: [category("Rent"), category("Food")],
            },
          ],
        };
      else if (path.endsWith("/months"))
        data = {
          months: history.map((month) => ({
            month,
            deleted: false,
            note: "UNUSED_MONTH_NOTE",
            income: 87654321,
          })),
        };
      else if (path.includes("/months/")) {
        const id = path.split("/").at(-1)!;
        if (failure?.id === id)
          return new Response("{}", {
            status: failure.status,
            headers: { "Retry-After": "60" },
          });
        abortMonth?.();
        data = {
          month: {
            month: id,
            categories: customMonthCategories || [
              category("Rent"),
              category("Food"),
            ],
          },
        };
      } else throw new Error("Unexpected endpoint " + path);
      return new Response(JSON.stringify({ data }), {
        headers: { "Content-Type": "application/json" },
      });
    }),
  );
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("tab cache and request reuse", () => {
  it("refuses to reuse or fetch summaries after authorization expires", async () => {
    const session = connection();
    await session.load("a", signal(), () => {}, false, now);
    calls = [];
    vi.setSystemTime(expiresAt + 1);
    await expect(
      session.load("a", signal(), () => {}, false, now),
    ).rejects.toMatchObject({ status: 401 });
    expect(calls).toEqual([]);
    expect(storage.length).toBe(0);
  });

  it("packs monthly values without losing zero activity, refunds or historical categories", async () => {
    customMonthCategories = [
      { ...category("Rent"), activity: 250 },
      { ...category("Food"), activity: 0 },
      { ...category("Historical"), activity: -750, hidden: true },
      { ...category("Internal"), activity: -999, internal: true },
    ];
    const first = await connection().load("a", signal(), () => {}, false, now);
    const packed = new TabCache("owner", expiresAt, storage).read<{
      activity: unknown[];
    }>("plan.month.2025-01-01");
    expect(packed?.activity).toEqual([
      ["Rent", 250],
      ["Food", 0],
    ]);
    calls = [];
    const restored = await connection().load(
      "a",
      signal(),
      () => {},
      false,
      now,
    );
    expect(calls).toEqual([]);
    expect(restored.data).toEqual(first.data);
    expect(restored.data.records.map((r) => r.name)).toEqual([
      "Rent",
      "Food",
      "Historical",
    ]);
    expect(restored.data.records[0].values["2025"][0]).toBe(-250);
  });
  it("loads once, then restores the selected plan and all summaries with zero requests", async () => {
    const first = await connection().load("a", signal(), () => {}, false, now);
    expect(calls).toHaveLength(15);
    calls = [];
    const reloaded = connection();
    expect(reloaded.selectedPlan()).toBe("a");
    const result = await reloaded.load("a", signal(), () => {}, false, now);
    expect(calls).toEqual([]);
    expect(result.data).toEqual(first.data);
    expect(result.checkedAt).toBe(first.checkedAt);
  });
  it("uses one request on Refresh when the plan has not changed", async () => {
    const session = connection();
    await session.load("a", signal(), () => {}, false, now);
    calls = [];
    await session.load("a", signal(), () => {}, true, now);
    expect(calls).toEqual(["/plans"]);
  });
  it("reloads changed category activity even when the month total is identical", async () => {
    const session = connection();
    const before = await session.load("a", signal(), () => {}, false, now);
    revision = "2026-12-12T12:01:00Z";
    recategorized = true;
    calls = [];
    const after = await session.load("a", signal(), () => {}, true, now);
    expect(calls).toHaveLength(15);
    expect(after.data.records[0].values["2025"][0]).toBe(500);
    expect(before.data.records[0].values["2025"][0]).toBe(1000);
    expect(
      after.data.records.reduce((s, r) => s + r.values["2025"][0], 0),
    ).toBe(1500);
  });
  it("does not trust an absent modification timestamp", async () => {
    revision = undefined;
    const session = connection();
    await session.load("a", signal(), () => {}, false, now);
    calls = [];
    await session.load("a", signal(), () => {}, true, now);
    expect(calls).toHaveLength(15);
  });
  it("resumes only missing months after an interrupted load and page reload", async () => {
    failure = { id: "2025-05-01", status: 500 };
    await expect(
      connection().load("a", signal(), () => {}, false, now),
    ).rejects.toThrow();
    const done = calls
      .filter(
        (path) => path.includes("/months/") && !path.endsWith(failure!.id),
      )
      .map((path) => path.split("/").at(-1));
    expect(done.length).toBeGreaterThan(0);
    failure = null;
    calls = [];
    const result = await connection().load("a", signal(), () => {}, false, now);
    expect(result.data.years).toEqual([2025]);
    expect(
      calls.every(
        (path) =>
          path.includes("/months/") && !done.includes(path.split("/").at(-1)),
      ),
    ).toBe(true);
    expect(calls).toHaveLength(12 - done.length);
  });
  it("retains a rate-limit pause across reloads, then resumes missing months", async () => {
    failure = { id: "2025-05-01", status: 429 };
    await expect(
      connection().load("a", signal(), () => {}, false, now),
    ).rejects.toMatchObject({ status: 429 });
    calls = [];
    await expect(
      connection().load("a", signal(), () => {}, false, now),
    ).rejects.toMatchObject({ status: 429 });
    expect(calls).toEqual([]);
    vi.setSystemTime(now.getTime() + 61000);
    failure = null;
    await connection().load("a", signal(), () => {}, false, now);
    expect(calls.every((path) => path.includes("/months/"))).toBe(true);
  });
  it("clears the previous plan on switch and does not cache aborted responses", async () => {
    const session = connection();
    await session.load("a", signal(), () => {}, false, now);
    await session.load("b", signal(), () => {}, false, now);
    expect(connection().selectedPlan()).toBe("b");
    calls = [];
    await session.load("a", signal(), () => {}, false, now);
    expect(calls.filter((path) => path.includes("/months/"))).toHaveLength(12);
    const controller = new AbortController();
    abortMonth = () => controller.abort();
    await expect(
      session.load("b", controller.signal, () => {}, false, now),
    ).rejects.toThrow();
    expect(
      new TabCache("owner", expiresAt, storage).read("plan.month.2025-01-01"),
    ).toBe(null);
  });
  it("handles November to December to January without discarding unchanged history", async () => {
    history = [...dates(2025), ...dates(2026)];
    const session = connection();
    const november = await session.load(
      "a",
      signal(),
      () => {},
      false,
      new Date(2026, 10, 30),
    );
    expect(november.data.years).toEqual([2025]);
    calls = [];
    const december = await session.load("a", signal(), () => {}, false, now);
    expect(december.data.years).toEqual([2025, 2026]);
    expect(calls.filter((path) => path.includes("/months/"))).toHaveLength(12);
    expect(calls.some((path) => path.includes("/months/2025"))).toBe(false);
    calls = [];
    const january = await session.load(
      "a",
      signal(),
      () => {},
      false,
      new Date(2027, 0, 1),
    );
    expect(january.data.partialYears).toEqual([]);
    expect(calls).toHaveLength(3);
  });
  it("stores only comparison fields and separates authorizations", async () => {
    await connection().load("a", signal(), () => {}, false, now);
    const saved = Array.from({ length: storage.length }, (_, i) =>
      storage.getItem(storage.key(i)!),
    ).join();
    expect(saved).not.toMatch(/UNUSED|87654321|fictional-token/);
    calls = [];
    await connection("another-authorization").load(
      "a",
      signal(),
      () => {},
      false,
      now,
    );
    expect(calls).toHaveLength(15);
  });
  it("falls back to memory when browser storage is full", async () => {
    vi.spyOn(storage, "setItem").mockImplementation(() => {
      throw new DOMException("Full", "QuotaExceededError");
    });
    const session = connection();
    const result = await session.load("a", signal(), () => {}, false, now);
    expect(result.cacheAvailable).toBe(false);
    calls = [];
    await session.load("a", signal(), () => {}, false, now);
    expect(calls).toEqual([]);
  });
  it("discards stale persisted values when an update fails", () => {
    const cache = new TabCache("owner", expiresAt, storage);
    cache.write("display", "amounts");
    cache.write("sample", "old summary");
    vi.spyOn(storage, "setItem").mockImplementation(() => {
      throw new DOMException("Full", "QuotaExceededError");
    });
    cache.write("display", "percent");
    cache.write("sample", "new summary");
    expect(cache.available).toBe(false);
    expect(cache.read("display")).toBe("percent");
    expect(cache.read("sample")).toBe("new summary");
    const reloaded = new TabCache("owner", expiresAt, storage);
    expect(reloaded.read("display")).toBe(null);
    expect(reloaded.read("sample")).toBe(null);
  });
  it("rejects corrupted cache entries and clears financial data on expiry or disconnect", async () => {
    const cache = new TabCache("owner", expiresAt, storage);
    storage.setItem("sankey-yoy.cache.catalog", "invalid json");
    expect(cache.read("catalog")).toBe(null);
    await connection().load("a", signal(), () => {}, false, now);
    storage.setItem("unrelated", "keep");
    storage.setItem(
      "sankey-yoy.token",
      JSON.stringify({ accessToken: "fictional", expiresAt: Date.now() - 1 }),
    );
    expect(readToken()).toBe(null);
    expect(storage.length).toBe(1);
    expect(storage.getItem("unrelated")).toBe("keep");
    cache.write("sample", "financial");
    clearSession();
    expect(storage.length).toBe(1);
    vi.setSystemTime(expiresAt + 1);
    expect(cache.read("sample")).toBe(null);
  });
  it("binds cache entries to the token without storing another bearer-token copy", async () => {
    const cache = await openTabCache({
      accessToken: "private-bearer",
      expiresAt,
    });
    cache.write("sample", { amount: 100 });
    expect(storage.getItem("sankey-yoy.cache.sample")).not.toContain(
      "private-bearer",
    );
    const other = await openTabCache({
      accessToken: "different-bearer",
      expiresAt,
    });
    expect(other.read("sample")).toBe(null);
  });
});
