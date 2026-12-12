import { describe, it, expect, vi, beforeEach } from "vitest";
import { eligibleYears, chartData, type Group, type Plan } from "./data";
import { loadMonths } from "./api";
import { captureCallback, readToken, clearSession } from "./auth";
const months = (year: number) =>
  Array.from(
    { length: 12 },
    (_, i) => `${year}-${String(i + 1).padStart(2, "0")}-01`,
  );
const plan: Plan = {
  id: "demo",
  name: "Fictional",
  first_month: "2022-07-01",
  last_month: "2026-12-01",
  currency_format: { iso_code: "JPY", decimal_digits: 0 },
};
describe("calendar history", () => {
  const history = [
    ...months(2022).slice(6),
    ...months(2023),
    ...months(2024),
    ...months(2025),
    ...months(2026),
  ];
  it("excludes incomplete first year and current year until December", () =>
    expect(eligibleYears(history, new Date(2026, 10, 30))).toEqual([
      2023, 2024, 2025,
    ]));
  it("includes December current year and promotes it at January rollover", () => {
    expect(eligibleYears(history, new Date(2026, 11, 1))).toEqual([
      2023, 2024, 2025, 2026,
    ]);
    expect(eligibleYears(history, new Date(2027, 0, 1))).toEqual([
      2023, 2024, 2025, 2026,
    ]);
  });
  it("does not turn a missing historical month into a complete year", () =>
    expect(eligibleYears(months(2024).slice(1), new Date(2026, 11, 1))).toEqual(
      [],
    ));
});
describe("monthly aggregation", () => {
  it("keeps hidden history, current names, refunds and currency; excludes payment bookkeeping", () => {
    const group = {
      id: "g",
      name: "🏡 Home",
      internal: false,
      deleted: false,
      categories: [
        {
          id: "a",
          name: "🏡 Renamed",
          internal: false,
          deleted: false,
          hidden: true,
        },
      ],
    } as Group;
    const credit = {
      id: "c",
      name: "Credit Card Payments",
      internal: false,
      deleted: false,
      categories: [{ id: "cc" }],
    } as Group;
    const row = {
      id: "a",
      name: "Old",
      category_group_id: "g",
      hidden: true,
      internal: false,
      deleted: false,
      activity: -1000500,
    };
    const result = chartData(
      plan,
      [group, credit],
      [
        { month: "2023-01-01", categories: [row, { ...row, id: "cc" }] },
        { month: "2023-02-01", categories: [{ ...row, activity: 100000 }] },
      ],
      [2023],
      new Date(2026, 11, 1),
    );
    expect(result.records).toHaveLength(1);
    expect(result.records[0].name).toBe("🏡 Renamed");
    expect(result.records[0].values["2023"].reduce((a, b) => a + b, 0)).toBe(
      900500,
    );
    expect(result.currency).toBe("JPY");
    expect(result.digits).toBe(0);
  });
});
describe("resumable loader", () => {
  it("uses at most two requests and resumes only missing months after failure", async () => {
    const cache = new Map<string, string>();
    let concurrent = 0,
      max = 0;
    await loadMonths(
      ["a", "b", "c"],
      cache,
      async (id) => {
        concurrent++;
        max = Math.max(max, concurrent);
        await Promise.resolve();
        concurrent--;
        if (id === "b") throw new Error("429");
        return id;
      },
      () => {},
      new AbortController().signal,
    ).catch(() => {});
    expect(max).toBeLessThanOrEqual(2);
    const fetched: string[] = [];
    await loadMonths(
      ["a", "b", "c"],
      cache,
      async (id) => {
        fetched.push(id);
        return id;
      },
      () => {},
      new AbortController().signal,
    );
    expect(fetched).not.toContain("a");
    expect(cache.size).toBe(3);
  });
  it("does not cache a response from an aborted plan", async () => {
    const cache = new Map();
    const controller = new AbortController();
    await loadMonths(
      ["a"],
      cache,
      async () => {
        controller.abort();
        return "private";
      },
      () => {},
      controller.signal,
    );
    expect(cache.size).toBe(0);
  });
});
describe("OAuth callbacks", () => {
  let values: Map<string, string>;
  beforeEach(() => {
    values = new Map();
    vi.stubGlobal("sessionStorage", {
      getItem: (k: string) => values.get(k) || null,
      setItem: (k: string, v: string) => values.set(k, v),
      removeItem: (k: string) => values.delete(k),
    });
    vi.stubGlobal("location", {
      hash: "",
      pathname: "/",
      origin: "https://example.test",
    });
    vi.stubGlobal("history", { replaceState: vi.fn() });
  });
  function callback(state: string) {
    location.hash =
      "#access_token=fictional&token_type=bearer&expires_in=7200&state=" +
      state;
  }
  it("rejects unsolicited or mismatched tokens and strips the fragment", () => {
    callback("a");
    expect(captureCallback()).toMatch(/verified/);
    expect(history.replaceState).toHaveBeenCalled();
    expect(readToken()).toBe(null);
    values.set(
      "sankey-yoy.state",
      JSON.stringify({ value: "b", created: Date.now() }),
    );
    expect(captureCallback()).toMatch(/verified/);
  });
  it("accepts a matching fresh state once and expires the token", () => {
    values.set(
      "sankey-yoy.state",
      JSON.stringify({ value: "a", created: Date.now() }),
    );
    callback("a");
    expect(captureCallback()).toBe(null);
    expect(readToken()?.accessToken).toBe("fictional");
    expect(captureCallback()).toMatch(/verified/);
    values.set(
      "sankey-yoy.token",
      JSON.stringify({ accessToken: "fictional", expiresAt: 0 }),
    );
    expect(readToken()).toBe(null);
  });
  it("handles denial and expired state without retaining credentials", () => {
    values.set(
      "sankey-yoy.state",
      JSON.stringify({ value: "a", created: Date.now() - 700000 }),
    );
    callback("a");
    expect(captureCallback()).toMatch(/expired/);
    clearSession();
    expect(readToken()).toBe(null);
  });
});
