import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";
import { TabCache, openTabCache, planScope } from "./session-cache";
import { YnabSession } from "./ynab-session";
import {
  authorize,
  captureCallback,
  clearSession,
  expireSession,
  readToken,
} from "./auth";
import { pruneMonths } from "./month-cache";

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
let account: string;
let planIds: string[];
let revisions: Map<string, string | undefined>;
let monthlyActivity: Map<string, number | undefined>;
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
  account = "private-user";
  planIds = ["a", "b"];
  revisions = new Map();
  monthlyActivity = new Map();
  customMonthCategories = null;
  vi.stubGlobal("localStorage", null);
  vi.stubGlobal("sessionStorage", storage);
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: string) => {
      const path = String(input).replace("https://api.ynab.com/v1", "");
      calls.push(path);
      const activity = (id: string) =>
        monthlyActivity.has(id) ? monthlyActivity.get(id) : -1500;
      const plan = (id: string) => ({
        id,
        name: id,
        first_month: "2025-01-01",
        last_month: "2026-12-01",
        last_modified_on: revisions.has(id) ? revisions.get(id) : revision,
        currency_format: {
          iso_code: "EUR",
          decimal_digits: 2,
          example_format: "UNUSED_CURRENCY",
        },
        accounts: ["UNUSED_ACCOUNT"],
      });
      let data;
      if (path === "/user") data = { user: { id: account } };
      else if (path === "/plans")
        data = { plans: planIds.map(plan), default_plan: planIds.length ? plan(planIds[0]) : null };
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
            activity: activity(month),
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
            activity: activity(id),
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
      value: { activity: unknown[] };
    }>(planScope("a") + "month.2025-01-01");
    expect(packed?.value.activity).toEqual([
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
  it("reports cached and newly loaded months in calendar order for each year", async () => {
    history = ["2026-03-01", ...dates(2025), "2026-01-01"];
    await connection().load("a", signal(), () => {}, false, now);
    new TabCache("owner", expiresAt, storage).clear(planScope("a") + "month.2026-01-01");

    const progress = vi.fn();
    await connection().load("a", signal(), progress, false, now);
    const complete = { year: 2025, months: Array(12).fill(true) };
    expect(progress).toHaveBeenNthCalledWith(1, [
      complete,
      { year: 2026, months: [false, true] },
    ]);
    expect(progress).toHaveBeenLastCalledWith([
      complete,
      { year: 2026, months: [true, true] },
    ]);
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
  it("restores each plan independently with tab storage alone", async () => {
    const session = connection();
    const first = await session.load("a", signal(), () => {});
    recategorized = true;
    const second = await session.load("b", signal(), () => {});
    expect(second.data).not.toEqual(first.data);
    const reloaded = connection();
    expect(reloaded.selectedPlan()).toBe("b");
    calls = [];
    expect((await reloaded.load("a", signal(), () => {})).data).toEqual(first.data);
    expect(connection().selectedPlan()).toBe("a");
    expect((await reloaded.load("b", signal(), () => {})).data).toEqual(second.data);
    expect(calls).toEqual([]);
  });
  it("does not cache aborted responses or discard the previous plan", async () => {
    const session = connection();
    await session.load("a", signal(), () => {});
    const controller = new AbortController();
    abortMonth = () => controller.abort();
    await expect(
      session.load("b", controller.signal, () => {}, false, now),
    ).rejects.toThrow();
    expect(
      new TabCache("owner", expiresAt, storage).read(planScope("b") + "month.2025-01-01"),
    ).toBe(null);
    calls = [];
    await session.load("a", signal(), () => {});
    expect(calls).toEqual([]);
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

describe("browser spending cache", () => {
  const hour = 3600000;
  let browser: MemoryStorage;
  const keys = () => Array.from({ length: browser.length }, (_, i) => browser.key(i)!);
  const monthKey = (id: string) => {
    const matches = keys().filter((key) => key.endsWith("." + id));
    expect(matches).toHaveLength(1);
    return matches[0];
  };
  const monthCalls = () => calls.filter((path) => path.includes("/months/"));
  const load = (session: YnabSession, refresh = false) =>
    session.load("a", signal(), () => {}, refresh);
  let logins: number;
  async function login(planId = "a") {
    calls = [];
    expiresAt = Date.now() + 2 * hour;
    const session = connection("login-" + ++logins);
    await session.load(planId, signal(), () => {});
    return session;
  }
  beforeEach(() => {
    browser = new MemoryStorage();
    vi.stubGlobal("localStorage", browser);
    history = [...dates(2025), ...dates(2026)];
    logins = 0;
  });

  it.each([false, true])(
    "reconnects after OAuth expiry without redownloading 108 months (modified=%s)",
    async (modified) => {
      history = Array.from({ length: 9 }, (_, i) => dates(2018 + i)).flat();
      vi.stubGlobal("location", {
        origin: "https://example.test",
        pathname: "/",
        hash: "",
        assign: vi.fn(),
      });
      vi.stubGlobal("history", { replaceState: vi.fn() });
      async function signIn(token: string) {
        authorize("fictional-public-client");
        const state = JSON.parse(storage.getItem("sankey-yoy.state")!);
        location.hash = `#access_token=${token}&token_type=bearer&expires_in=7200&state=${state.value}`;
        expect(captureCallback()).toBeNull();
        const auth = readToken()!;
        return load(new YnabSession(auth.accessToken, await openTabCache(auth)));
      }
      await signIn("first");
      expect(monthCalls()).toHaveLength(108);
      vi.advanceTimersByTime(3 * hour);
      expect(readToken()).toBeNull();
      expect(pruneMonths()).toBe(true);
      expect(browser.length).toBe(106);

      calls = [];
      if (modified) revision = "2026-12-12T13:02:00Z";
      const result = await signIn("second");
      expect(calls).toContain("/user");
      expect(calls).toContain("/plans");
      expect(monthCalls()).toHaveLength(2);
      expect(monthCalls().sort()).toEqual([
        "/plans/a/months/2026-11-01",
        "/plans/a/months/2026-12-01",
      ]);
      expect(result.monthsFromEarlierRevision).toBe(modified ? 106 : 0);
    },
  );

  it("uses the month index to find changed totals and falls back when a total is missing", async () => {
    monthlyActivity.set("2025-01-01", 0);
    monthlyActivity.set("2025-02-01", undefined);
    await login();
    vi.advanceTimersByTime(3 * hour);
    revision = "2026-12-12T13:02:00Z";
    monthlyActivity.set("2025-02-01", -1500);
    monthlyActivity.set("2025-03-01", 0);
    monthlyActivity.set("2025-04-01", undefined);
    await login();
    expect(monthCalls().sort()).toEqual([
      "/plans/a/months/2025-02-01",
      "/plans/a/months/2025-03-01",
      "/plans/a/months/2025-04-01",
      "/plans/a/months/2026-11-01",
      "/plans/a/months/2026-12-01",
    ]);
  });

  it("flags equal-total history across reloads until Refresh resolves recategorization", async () => {
    await login();
    vi.advanceTimersByTime(3 * hour);
    revision = "2026-12-12T13:02:00Z";
    recategorized = true;
    await login();
    calls = [];
    const restored = connection("login-2");
    const before = await load(restored);
    expect(calls).toEqual([]);
    expect(before.monthsFromEarlierRevision).toBe(22);
    expect(before.data.records[0].values["2025"][0]).toBe(1000);
    expect(before.data.records[0].values["2026"][11]).toBe(500);
    const after = await load(restored, true);
    expect(monthCalls()).toHaveLength(22);
    expect(after.monthsFromEarlierRevision).toBe(0);
    expect(after.data.records[0].values["2025"][0]).toBe(500);
    calls = [];
    expect((await load(restored, true)).monthsFromEarlierRevision).toBe(0);
    expect(calls).toEqual(["/plans"]);
  });

  it("never renews history from a different revision, even on repeated sign-ins", async () => {
    await login();
    const before = browser.getItem(monthKey("2025-01-01"));
    revision = "2026-12-12T13:02:00Z";
    for (const gap of [3, 43]) {
      vi.advanceTimersByTime(gap * hour);
      await login();
      expect(monthCalls()).toHaveLength(2);
      expect(browser.getItem(monthKey("2025-01-01"))).toEqual(before);
    }
    vi.advanceTimersByTime(2 * hour);
    const fresh = await login();
    expect(monthCalls()).toHaveLength(24);
    expect((await load(fresh)).monthsFromEarlierRevision).toBe(0);
  });

  it("keeps matching history on one plan when refreshing another after login", async () => {
    await login();
    revisions.set("a", "2026-12-12T13:02:00Z");
    const next = await login("b");
    await next.load("b", signal(), () => {}, true);
    calls = [];
    expect((await load(next)).monthsFromEarlierRevision).toBe(22);
    expect(monthCalls()).toHaveLength(2);
  });

  it.each(["reload", "login", "changed plan"])(
    "upgrades old summaries only on an exact revision match (%s)",
    async (scenario) => {
      const session = await login();
      const scope = planScope("a");
      session.cache.write(scope + "meta", { monthOwner: "old-format" });
      session.cache.write(scope + "view", { years: [2025] });
      for (const key of keys()) {
        const { revision, value, expiresAt, recent } = JSON.parse(browser.getItem(key)!);
        delete value.total;
        browser.setItem(
          `sankey-yoy.month.${revision}.${value.month}`,
          JSON.stringify({ owner: revision, value, expiresAt, recent }),
        );
        browser.removeItem(key);
      }
      if (scenario === "changed plan") revision = "2026-12-12T12:01:00Z";
      if (scenario === "reload") {
        calls = [];
        const reloaded = connection("login-1");
        await load(reloaded);
        expect(reloaded.cache.read(scope + "view")).toEqual({ years: [2025] });
      } else await login();
      expect(monthCalls()).toHaveLength(scenario === "changed plan" ? 24 : 0);
      expect(browser.length).toBe(24);
      revision = "2026-12-12T13:02:00Z";
      await login();
      expect(monthCalls()).toHaveLength(2);
    },
  );

  it("keeps overlapping months separate and reuses both plans after reconnecting", async () => {
    const session = await login();
    const a = await load(session);
    recategorized = true;
    calls = [];
    const b = await session.load("b", signal(), () => {});
    expect(b.data).not.toEqual(a.data);
    expect(monthCalls()).toHaveLength(24);
    expect(browser.length).toBe(48);
    expect(keys().every((key) => /^sankey-yoy\.month\.[a-f0-9]{64}\.\d{4}-\d{2}-01$/.test(key))).toBe(true);
    calls = [];
    expect((await load(session)).data).toEqual(a.data);
    expect(calls).toEqual([]);
    expireSession();
    const next = await login("b");
    expect((await next.load("b", signal(), () => {})).data).toEqual(b.data);
    expect((await load(next)).data).toEqual(a.data);
    expect(monthCalls()).toEqual([]);
    expect(calls.filter((p) => p === "/user")).toHaveLength(1);
    expect(clearSession()).toBe(true);
    expect(browser.length).toBe(0);
    expect(storage.length).toBe(0);
  });

  it("renews history for all verified plans only at login and never renews recent months", async () => {
    const session = await login();
    await session.load("b", signal(), () => {});
    const expiry = (key: string) => JSON.parse(browser.getItem(key)!).expiresAt;
    const initial = keys().map(expiry);
    vi.advanceTimersByTime(hour / 4);
    await load(session, true);
    await session.load("b", signal(), () => {});
    expect(keys().map(expiry)).toEqual(initial);
    vi.advanceTimersByTime(hour / 4);
    const next = await login();
    expect(browser.length).toBe(48);
    for (const key of keys()) {
      expect(expiry(key)).toBe(/2026-(11|12)-01$/.test(key)
        ? now.getTime() + hour
        : Date.now() + 48 * hour);
    }
    vi.advanceTimersByTime(hour / 2);
    calls = [];
    await next.load("b", signal(), () => {});
    expect(monthCalls().sort()).toEqual([
      "/plans/b/months/2026-11-01",
      "/plans/b/months/2026-12-01",
    ]);
    vi.advanceTimersByTime(47 * hour);
    const later = await login();
    await later.load("b", signal(), () => {});
    expect(monthCalls()).toHaveLength(4);
  });

  it("invalidates only a revised plan, even when another plan is refreshed", async () => {
    const session = await login();
    await session.load("b", signal(), () => {});
    revisions.set("a", "2026-12-12T12:01:00Z");
    recategorized = true;
    calls = [];
    await session.load("b", signal(), () => {}, true);
    expect(calls).toEqual(["/plans"]);
    expect(browser.length).toBe(24);
    const a = await load(session);
    expect(a.data.records[0].values["2025"][0]).toBe(500);
    expect(monthCalls()).toHaveLength(24);
    expect(browser.length).toBe(48);
    calls = [];
    const b = await session.load("b", signal(), () => {});
    expect(b.data.records[0].values["2025"][0]).toBe(1000);
    expect(calls).toEqual([]);
  });

  it("prunes revoked plans and clears all previous plans on account change", async () => {
    const session = await login();
    await session.load("b", signal(), () => {});
    planIds = ["b"];
    await expect(load(session, true)).rejects.toThrow(/no longer accessible/);
    expect(browser.length).toBe(24);
    expect(session.cache.read(planScope("a") + "meta")).toBeNull();
    calls = [];
    await session.load("b", signal(), () => {});
    expect(calls).toEqual([]);
    planIds = ["a", "b"];
    await load(session, true);
    const oldKeys = keys();
    expect(oldKeys).toHaveLength(48);
    account = "new-private-user";
    await login();
    expect(monthCalls()).toHaveLength(24);
    expect(browser.length).toBe(24);
    expect(oldKeys.every((key) => browser.getItem(key) === null)).toBe(true);
  });

  it("retains a valid single-plan cache during upgrade without extending TTL", async () => {
    await login();
    for (const key of keys()) {
      browser.setItem("sankey-yoy.month." + key.slice(-10), browser.getItem(key)!);
      browser.removeItem(key);
    }
    vi.advanceTimersByTime(hour / 2);
    expect(pruneMonths()).toBe(true);
    expect(browser.length).toBe(24);
    expect(JSON.parse(browser.getItem(monthKey("2026-10-01"))!).expiresAt)
      .toBe(now.getTime() + 48 * hour);
    await login();
    expect(monthCalls()).toEqual([]);
  });

  it("verifies the account and plan on reconnect and renews only older months", async () => {
    const first = await login();
    expect(browser.length).toBe(24);
    const raw = Array.from({ length: browser.length }, (_, i) =>
      browser.getItem(browser.key(i)!),
    ).join();
    expect(raw).not.toMatch(/private-user|fictional-token|login-1|UNUSED|87654321/);
    const october = monthKey("2026-10-01");
    const november = monthKey("2026-11-01");
    const december = monthKey("2026-12-01");
    const saved = [october, november, december].map((id) => browser.getItem(id));
    vi.advanceTimersByTime(hour / 2);
    calls = [];
    await load(first);
    expect(calls).toEqual([]);
    expect(browser.getItem(october)).toEqual(saved[0]);
    expireSession();
    await login();
    expect(calls.sort()).toEqual(["/plans", "/plans/a/categories", "/plans/a/months", "/user"]);
    expect(browser.getItem(october)).not.toEqual(saved[0]);
    expect(browser.getItem(november)).toEqual(saved[1]);
    expect(browser.getItem(december)).toEqual(saved[2]);
    vi.advanceTimersByTime(hour / 2);
    await login();
    expect(monthCalls().sort()).toEqual([
      "/plans/a/months/2026-11-01",
      "/plans/a/months/2026-12-01",
    ]);
  });

  it("never resurrects expired history, even after successive logins", async () => {
    await login();
    for (const gap of [47, 47]) {
      vi.advanceTimersByTime(gap * hour);
      expect(readToken()).toBeNull();
      await login();
      expect(monthCalls()).toHaveLength(2);
    }
    vi.advanceTimersByTime(48 * hour);
    await login();
    expect(monthCalls()).toHaveLength(24);
  });

  it("enforces the hour in memory, on reload and on Refresh without polling", async () => {
    const session = await login();
    calls = [];
    vi.advanceTimersByTime(hour - 1);
    await load(session);
    expect(calls).toEqual([]);
    vi.advanceTimersByTime(1);
    await load(session, true);
    expect(calls.sort()).toEqual([
      "/plans",
      "/plans/a/months/2026-11-01",
      "/plans/a/months/2026-12-01",
    ]);
    calls = [];
    await load(connection("login-1"));
    expect(calls).toEqual([]);
  });

  it("treats December as the previous month in January", async () => {
    vi.setSystemTime(new Date(2027, 0, 2));
    await login();
    vi.advanceTimersByTime(hour);
    await login();
    expect(monthCalls()).toEqual(["/plans/a/months/2026-12-01"]);
  });

  it("keeps an existing one-hour limit when a month becomes historical", async () => {
    vi.setSystemTime(new Date(2026, 11, 31, 23, 45));
    await login();
    vi.advanceTimersByTime(hour / 2);
    await login();
    expect(monthCalls()).toEqual([]);
    vi.advanceTimersByTime(hour / 2);
    await login();
    expect(monthCalls()).toHaveLength(2);
  });

  it("isolates accounts and plans, and never reuses recent or unverifiable data across revisions", async () => {
    await login();
    account = "another-user";
    await login();
    expect(monthCalls()).toHaveLength(24);
    await login("b");
    expect(monthCalls()).toHaveLength(24);
    revision = "2026-12-12T12:01:00Z";
    await login("b");
    expect(monthCalls()).toHaveLength(2);
    revision = undefined;
    await login("b");
    expect(monthCalls()).toHaveLength(24);
    expect(browser.length).toBe(0);
  });

  it("does not reuse or extend a cached plan if identity verification fails", async () => {
    await login();
    const key = monthKey("2025-01-01");
    const original = browser.getItem(key);
    vi.advanceTimersByTime(3 * hour);
    account = "";
    await expect(login()).rejects.toThrow(/verify your account/);
    expect(monthCalls()).toEqual([]);
    expect(browser.getItem(key)).toBe(original);
  });

  it("prunes damaged and expired records on return without a token", async () => {
    await login();
    browser.setItem(monthKey("2025-01-01"), "invalid json");
    vi.advanceTimersByTime(3 * hour);
    expect(pruneMonths()).toBe(true);
    expect(browser.length).toBe(21);
    vi.advanceTimersByTime(45 * hour);
    expect(pruneMonths()).toBe(false);
    expect(browser.length).toBe(0);
  });

  it("distinguishes automatic expiry from explicit deletion and preserves unrelated data", async () => {
    await login();
    browser.setItem("other", "keep");
    storage.setItem("other", "keep");
    storage.setItem("sankey-yoy.token", JSON.stringify({ accessToken: "test", expiresAt }));
    vi.advanceTimersByTime(2 * hour);
    expect(readToken()).toBeNull();
    expect(storage.length).toBe(1);
    expect(pruneMonths()).toBe(true);
    await login();
    expect(monthCalls()).toHaveLength(2);
    expect(clearSession()).toBe(true);
    expect(browser.length).toBe(1);
    expect(storage.length).toBe(1);
    expect(browser.getItem("other")).toBe("keep");
    await login();
    expect(monthCalls()).toHaveLength(24);
  });

  it("falls back to the tab when persistent storage is full", async () => {
    vi.spyOn(browser, "setItem").mockImplementation(() => {
      throw new DOMException("Full", "QuotaExceededError");
    });
    const first = await login();
    expect(first.cache.available).toBe(false);
    expect(browser.length).toBe(0);
    calls = [];
    await load(connection("login-1"));
    expect(calls).toEqual([]);
    vi.advanceTimersByTime(hour);
    await load(first);
    expect(monthCalls()).toHaveLength(2);
  });
});
