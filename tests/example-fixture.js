(() => {
  const storage = sessionStorage;
  const browser = localStorage;
  browser.setItem("sankey-yoy.month.2024-01-01", "fictional-month");
  storage.setItem("sankey-yoy.token", JSON.stringify({ accessToken: "fictional-isolation-token", expiresAt: Date.now() + 3600000 }));
  storage.setItem("sankey-yoy.cache.plan.view", "fictional-saved-view");
  const before = JSON.stringify(Object.keys(storage).sort().map((key) => [key, storage.getItem(key)]));
  const fail = (message) => { document.documentElement.dataset.checkError = "FAILED " + message; };
  window.addEventListener("error", (event) => fail(event.message));
  window.addEventListener("unhandledrejection", (event) => fail(event.reason?.message || "Unhandled rejection"));
  let requests = 0;
  window.fetch = async () => { requests++; throw Error("The public example must not fetch config or financial data"); };
  if (new URLSearchParams(location.search).has("blocked-storage"))
    for (const key of ["sessionStorage", "localStorage"])
      Object.defineProperty(window, key, { configurable: true, get() { throw new DOMException("Denied", "SecurityError"); } });
  let attempts = 0;
  const timer = setInterval(() => {
    const $ = (id) => document.getElementById(id);
    if (!$("comparison-rows")) {
      if (++attempts > 100) { clearInterval(timer); fail("Example did not load"); }
      return;
    }
    clearInterval(timer);
    let checks = 0;
    const check = (ok, message) => { if (!ok) throw Error(message); checks++; };
    try {
      check(document.querySelectorAll("[data-group]").length === 3 && document.querySelectorAll("[data-category]").length === 12, "Example has twelve categories in three groups");
      check($("cards").children.length === 5 && $("comparison-rows").rows.length === 12, "All five years and twelve comparison rows load");
      check($("amounts").getAttribute("aria-pressed") === "true" && $("categories").getAttribute("aria-pressed") === "true", "Example starts with category amounts");
      check(!document.querySelector(".app-nav select") && !document.body.textContent.includes("Disconnect"), "Example does not expose live-plan controls");
      $("percent").click();
      check(!/\p{Sc}|\bEUR\b/u.test(document.querySelector(".layout").innerHTML), "Example percentage mode hides money everywhere");
      const changes = [...$("comparison-rows").rows].map((row) => Math.abs(parseFloat(row.cells[3].textContent)));
      check(changes.every((value, index) => !index || changes[index - 1] >= value), "Example table ranks largest share changes first");
      $("exclude-savings").click();
      check($("selection-count").textContent === "8/12", "Savings exclusion removes the four savings and goals categories");
      $("none").click();
      check($("comparison-rows").rows.length === 0, "Empty example selections remain recoverable");
      $("reset").click();
      check($("selection-count").textContent === "12/12" && $("percent").getAttribute("aria-pressed") === "true", "Reset restores all categories without revealing money");
      check(requests === 0, "The example makes no config or YNAB requests");
      check(browser.getItem("sankey-yoy.month.2024-01-01") === "fictional-month", "Example leaves browser spending summaries untouched");
      check(JSON.stringify(Object.keys(storage).sort().map((key) => [key, storage.getItem(key)])) === before, "Example leaves the signed-in tab's authorization and preferences untouched");
      check(document.documentElement.scrollWidth <= innerWidth + 1, "Example fits the viewport");
      document.documentElement.dataset.checkResult = `PASS ${checks} public example assertions`;
    } catch (error) { fail(error.message); }
  }, 50);
})();
