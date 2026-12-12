import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { privateLabel, csvLabel } from "./privacy";
import { restoreView } from "./view";
import {
  readToken,
  clearSession,
  captureCallback,
  acceptsPrivacy,
  acceptPrivacy,
  authorize,
  PRIVACY_VERSION,
} from "./auth";
import { canSaveSession } from "./browser-storage";
import { TabCache } from "./session-cache";
import { get } from "./api";

function memoryStorage(): Storage {
  const values = new Map<string, string>();
  return {
    get length() {
      return values.size;
    },
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => {
      values.set(key, value);
    },
    removeItem: (key) => {
      values.delete(key);
    },
    key: (i) => [...values.keys()][i] ?? null,
    clear: () => values.clear(),
  };
}
afterEach(() => vi.unstubAllGlobals());
describe("privacy-safe labels and exports", () => {
  it.each([
    "🍎 Food | €400",
    "🍎 Food | 400 €",
    "🍎 Food | EUR 400",
    "🍎 Food | 400 EUR",
    "🍎 Food | €1 234,56",
    "🍎 Food | €1\u202f234,56",
    "🍎 Food | $2.5K",
    "🍎 Food | 2.5K USD",
  ])("removes embedded money from %s", (name) => {
    expect(privateLabel(name, true)).toBe("🍎 Food");
    expect(privateLabel(name, false)).toBe(name);
  });
  it("keeps emoji, ordinary numbers and date labels", () => {
    expect(privateLabel("🎿 Sölden '24 · 1Password", true)).toBe(
      "🎿 Sölden '24 · 1Password",
    );
  });
  it.each([
    '=HYPERLINK("https://example.test")',
    "+SUM(A1)",
    "  @SUM(A1)",
    "\t-2+3",
  ])("prevents spreadsheet formulas in category labels", (label) =>
    expect(csvLabel(label)).toBe("'" + label),
  );
});
describe("private view preferences", () => {
  it("restores selections by category ID after reorder and keeps percent mode", () => {
    const restored = restoreView(
      {
        display: "percent",
        level: "categories",
        selectedIds: ["rent"],
        allCategories: false,
        years: [2025],
        availableYears: [2024, 2025],
      },
      ["food", "rent"],
      [2024, 2025, 2026],
    );
    expect(restored).toEqual({
      display: "percent",
      level: "categories",
      selectedIds: ["rent"],
      years: [2025],
    });
  });
  it("adds new years and categories only when the previous view selected all", () => {
    const restored = restoreView(
      {
        selectedIds: ["rent"],
        allCategories: true,
        years: [2025],
        availableYears: [2025],
      },
      ["food", "rent"],
      [2025, 2026],
    );
    expect(restored.selectedIds).toEqual(["food", "rent"]);
    expect(restored.years).toEqual([2025, 2026]);
  });
  it("accepts empty selections and ignores damaged preference arrays", () => {
    expect(
      restoreView({ selectedIds: [], years: [] }, ["rent"], [2025]),
    ).toMatchObject({ selectedIds: [], years: [] });
    expect(() =>
      restoreView({ availableYears: "bad" } as never, ["rent"], [2025]),
    ).not.toThrow();
  });
});
describe("storage and consent boundaries", () => {
  let storage: Storage;
  beforeEach(() => {
    storage = memoryStorage();
    vi.stubGlobal("sessionStorage", storage);
    vi.stubGlobal("location", {
      origin: "https://example.test",
      pathname: "/",
      hash: "",
      assign: vi.fn(),
    });
    vi.stubGlobal("history", { replaceState: vi.fn() });
  });
  it("does not crash when the browser denies sessionStorage access", () => {
    const denied = new Proxy(storage, {
      get() {
        throw new DOMException("Denied", "SecurityError");
      },
    });
    vi.stubGlobal("sessionStorage", denied);
    expect(readToken()).toBe(null);
    expect(clearSession()).toBe(false);
    expect(canSaveSession()).toBe(false);
    const cache = new TabCache("owner", Date.now() + 7200000);
    cache.write("sample", 1);
    expect(cache.read("sample")).toBe(1);
    expect(cache.available).toBe(false);
  });
  it("requires renewed privacy consent for an existing authorization", () => {
    const token = { accessToken: "fictional", expiresAt: Date.now() + 7200000 };
    expect(acceptsPrivacy(token)).toBe(false);
    expect(storage.getItem("sankey-yoy.token")).toBe(null);
    const accepted = acceptPrivacy(token);
    expect(acceptsPrivacy(accepted)).toBe(true);
    expect(
      JSON.parse(storage.getItem("sankey-yoy.token")!).privacyVersion,
    ).toBe(PRIVACY_VERSION);
  });
  it("records the disclosed privacy version on a new OAuth connection", () => {
    authorize("fictional-public-client");
    const state = JSON.parse(storage.getItem("sankey-yoy.state")!);
    expect(state.privacyVersion).toBe(PRIVACY_VERSION);
    location.hash = `#access_token=fictional&token_type=bearer&expires_in=7200&state=${state.value}`;
    expect(captureCallback()).toBe(null);
    expect(acceptsPrivacy(readToken()!)).toBe(true);
    expect(storage.getItem("sankey-yoy.state")).toBe(null);
  });
  it.each([undefined, Date.now() + 60000, Date.now() - 700000])(
    "rejects a callback with an invalid creation time",
    (created) => {
      storage.setItem(
        "sankey-yoy.state",
        JSON.stringify({ value: "state", created }),
      );
      location.hash =
        "#access_token=fictional&token_type=bearer&expires_in=7200&state=state";
      expect(captureCallback()).toMatch(/expired|verified/);
      expect(history.replaceState).toHaveBeenCalled();
      expect(readToken()).toBe(null);
    },
  );
  it("clears the callback fragment even when storage writes fail", () => {
    storage.setItem(
      "sankey-yoy.state",
      JSON.stringify({ value: "state", created: Date.now() }),
    );
    storage.setItem = () => {
      throw new DOMException("Full", "QuotaExceededError");
    };
    location.hash =
      "#access_token=fictional&token_type=bearer&expires_in=7200&state=state";
    expect(captureCallback()).toMatch(/could not save/);
    expect(history.replaceState).toHaveBeenCalled();
    expect(readToken()).toBe(null);
  });
});

it("restricts financial requests to direct, read-only, non-redirecting YNAB calls", async () => {
  const fetcher = vi.fn(
    async () => new Response(JSON.stringify({ data: { plans: [] } })),
  );
  vi.stubGlobal("fetch", fetcher);
  const signal = new AbortController().signal;
  await get("/plans", "fictional-token", signal);
  expect(fetcher).toHaveBeenCalledWith(
    "https://api.ynab.com/v1/plans",
    expect.objectContaining({
      method: "GET",
      redirect: "error",
      credentials: "omit",
      cache: "no-store",
      referrerPolicy: "no-referrer",
      headers: {
        Authorization: "Bearer fictional-token",
        Accept: "application/json",
      },
    }),
  );
});
