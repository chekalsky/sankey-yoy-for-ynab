(() => {
  const params = new URLSearchParams(location.search);
  if (location.pathname.endsWith("/preview.html")) {
    params.set("preview", "");
    params.set("comparison", "");
  }
  // The diagnostic HTML embeds this fixture. Run the app at its public URL,
  // then restore the harness URL before a real reload so the mocks survive.
  const harness = location.pathname + location.search;
  history.replaceState(null, "", location.hash ? "/" + location.hash : "/app" + location.search);
  function reloadFixture(hash = "") {
    history.replaceState(null, "", harness + hash);
    location.reload();
  }
  const RealDate = Date;
  let started = RealDate.now();
  try {
    const saved = Number(sessionStorage.getItem("fictional.clock-start"));
    if (Number.isFinite(saved) && saved > 0) started = saved;
    else sessionStorage.setItem("fictional.clock-start", String(started));
  } catch {
    // The blocked-storage fixture still needs a working clock.
  }
  const fixtureTime = RealDate.UTC(2026, 11, 13, 12);
  window.Date = class extends RealDate {
    constructor(...args) {
      super(...(args.length ? args : [fixtureTime + RealDate.now() - started]));
    }
    static now() {
      return fixtureTime + RealDate.now() - started;
    }
  };
  const fail = (message) => {
    document.documentElement.dataset.checkError = "FAILED " + message;
  };
  window.addEventListener("error", (event) => {
    if (params.has("render-error") && event.message?.includes("Fictional render failure")) return;
    fail(event.message || "A browser resource did not load");
  });
  window.addEventListener("unhandledrejection", (event) =>
    fail(event.reason?.message || "Unhandled browser rejection"),
  );
  if (params.has("runner-failure")) throw Error("Fictional uncaught error");
  if (params.has("render-error")) {
    // Fail during mount regardless of the display mode.
    Intl.Segmenter = class {
      constructor() {
        throw Error("Fictional render failure");
      }
    };
  }
  const livingName = "🏡 Living | €777.77";
  const currency = params.get("currency") || "EUR";
  if (params.has("blocked-storage")) {
    Object.defineProperty(window, "sessionStorage", {
      configurable: true,
      get() {
        throw new DOMException("Denied", "SecurityError");
      },
    });
    const calls = [];
    window.fetch = async (input) => {
      calls.push(String(input));
      if (String(input) !== "/config.json")
        throw Error("Unexpected financial request");
      return new Response(JSON.stringify({ clientId: "fictional-client" }));
    };
    let attempts = 0;
    const timer = setInterval(() => {
      // The storage warning can render before the async config request finishes.
      const connect = document.querySelector(".connect-actions button.primary");
      if (
        connect?.textContent === "Connect to YNAB" &&
        document.body.textContent.includes(
          "Browser session storage is unavailable",
        )
      ) {
        clearInterval(timer);
        const ok =
          connect.disabled &&
          !calls.some((url) => url.includes("api.ynab.com"));
        document.body.insertAdjacentHTML(
          "afterbegin",
          `<p style="padding:16px;background:#dff4e7">${ok ? "PASS blocked storage shows recovery without YNAB requests" : "FAILED blocked storage"}</p>`,
        );
      } else if (++attempts > 100) {
        clearInterval(timer);
        document.body.insertAdjacentHTML(
          "afterbegin",
          "<p>FAILED blocked storage recovery did not finish loading</p>",
        );
      }
    }, 100);
    return;
  }
  const savedMonths = () => Object.keys(localStorage).filter((key) => key.startsWith("sankey-yoy.month."));
  const requests = [];
  let png = null,
    pngSource = null,
    csv = null;
  const original = URL.createObjectURL;
  URL.createObjectURL = function (blob) {
    if (blob.type === "image/png") png = blob;
    if (blob.type.startsWith("image/svg+xml")) pngSource = blob;
    if (blob.type.startsWith("text/csv")) csv = blob;
    return original.call(URL, blob);
  };
  HTMLAnchorElement.prototype.click = function () {};
  if (!sessionStorage.getItem("sankey-yoy.token") && !sessionStorage.getItem("fictional.reconnect"))
    sessionStorage.setItem(
      "sankey-yoy.token",
      JSON.stringify({
        accessToken: "fictional-test-token",
        expiresAt: Date.now() + 7200000,
      }),
    );
  const categories = [
    {
      id: "home",
      name: "🏡 Home",
      category_group_id: "living",
      activity: -1000000,
      internal: false,
      deleted: false,
      hidden: false,
    },
    {
      id: "food",
      name: "🍎 Food | €400",
      category_group_id: "living",
      activity: -2000000,
      internal: false,
      deleted: false,
      hidden: true,
    },
    {
      id: "travel",
      name: "✈️ Travel",
      category_group_id: "adventures",
      activity: -500000,
      internal: false,
      deleted: false,
      hidden: false,
    },
  ];
  if (params.has("comparison")) categories.push({
    id: "refund", name: "Refund | €100", category_group_id: "adventures",
    activity: 100000, internal: false, deleted: false, hidden: true,
  });
  let failNextCheck =
    params.has("initial-failure") &&
    !sessionStorage.getItem("fictional.reload-check");
  let updating = false;
  const modified = params.has("modified") && sessionStorage.getItem("fictional.reconnect") === "connected";
  function monthData(month) {
    const factor = Number(month.slice(0, 4)) - 2017;
    const rows = [...categories].reverse().map((c) => {
      let activity = c.activity * factor;
      if (params.has("comparison"))
        activity = month.startsWith("2026") ? { home: -1600000, food: -1800000, travel: -100000, refund: 200000 }[c.id] : c.activity;
      if (modified && month === "2020-06-01" && c.id === "food") activity -= 10000;
      return { ...c, activity };
    });
    return { month, activity: rows.reduce((sum, c) => sum + c.activity, 0), categories: rows };
  }
  let resumeMonths;
  const pendingMonths = new Promise((resolve) => { resumeMonths = resolve; });
  window.fetch = async (input, options) => {
    const url = String(input);
    requests.push({ url, method: options?.method || "GET" });
    let data;
    if (url === "/config.json")
      return new Response(JSON.stringify({ clientId: "fictional-client" }));
    if (!url.startsWith("https://api.ynab.com/v1/"))
      throw Error("Unexpected request " + url);
    const plan = {
      id: "fictional-plan",
      name: "Fictional household | 1 234,56 EUR",
      first_month: "2018-01-01",
      last_month: "2026-12-01",
      last_modified_on: updating || modified ? "2026-12-13T10:00:00Z" : "2026-12-01T10:00:00Z",
      currency_format: {
        iso_code: currency,
        decimal_digits: 2,
      },
    };
    if (url.endsWith("/plans") && failNextCheck) {
      failNextCheck = false;
      return new Response("{}", { status: 500 });
    }
    if (url.endsWith("/user")) data = {
      user: { id: params.has("other-account") ? "second-user" : "fictional-user" },
    };
    else if (url.endsWith("/plans"))
      data = {
        plans: [
          plan,
          { ...plan, id: "fictional-second-plan", name: "Second plan | $999" },
        ],
        default_plan: plan,
      };
    else if (url.endsWith("/categories"))
      data = {
        category_groups: [
          {
            id: "living",
            name: livingName,
            internal: false,
            deleted: false,
            categories: categories.slice(0, 2),
          },
          {
            id: "adventures",
            name: "✈️ Adventures",
            internal: false,
            deleted: false,
            categories: categories.slice(2),
          },
        ],
      };
    else if (url.endsWith("/months"))
      data = {
        months: [2018, 2019, 2020, 2021, 2022, 2023, 2024, 2025, 2026].flatMap(
          (y) =>
            Array.from({ length: 12 }, (_, i) => {
              const month = `${y}-${String(i + 1).padStart(2, "0")}-01`;
              return { month, activity: monthData(month).activity, deleted: false };
            }),
        ),
      };
    else if (url.includes("/months/")) {
      const month = url.split("/").at(-1);
      if (updating && month >= "2022-06-01") await pendingMonths;
      data = { month: monthData(month) };
    } else throw Error("Unexpected endpoint " + url);
    return new Response(JSON.stringify({ data }), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  };
  let tries = 0;
  let initialRetryRequests = null;
  const poll = setInterval(async () => {
    if (params.has("reconnect") && document.querySelector(".connect")) {
      clearInterval(poll);
      const clear = [...document.querySelectorAll("button")].find((b) => b.textContent === "Clear saved data");
      if (location.pathname !== "/" || !clear || sessionStorage.getItem("sankey-yoy.token") || savedMonths().length !== 106 ||
          requests.some((r) => r.url.includes("api.ynab.com")) || document.querySelector("#chart"))
        return fail("Automatic expiry must hide the dashboard and preserve only older months");
      if (document.querySelector(".fine").textContent !== 'Read-only access. Your data is cached in this browser for up to 2 days to avoid rate-limiting from YNAB. Click "Disconnect" anytime to clear all data from the browser cache. Privacy')
        return fail("Connection screen retention notice");
      if (sessionStorage.getItem("fictional.reconnect") === "clear") {
        clear.click();
        await new Promise((resolve) => setTimeout(resolve, 50));
        if (savedMonths().length || clear.isConnected) return fail("Clear saved data after expiry");
        document.documentElement.dataset.checkResult = "PASS expiry, reconnect, reuse and deletion";
      } else {
        sessionStorage.setItem("sankey-yoy.state", JSON.stringify({ value: "return", created: Date.now() }));
        sessionStorage.setItem("fictional.reconnect", "connected");
        reloadFixture("#access_token=second-fictional-token&token_type=bearer&expires_in=7200&state=return");
      }
      return;
    }
    if (params.has("render-error")) {
      if (document.querySelector(".recovery")) {
        clearInterval(poll);
        const ok =
          document.body.textContent.includes("The dashboard could not open") &&
          document.querySelector(".recovery button")?.textContent === "Disconnect and clear data" &&
          !document.body.textContent.includes("invalid-private-value");
        document.body.insertAdjacentHTML(
          "afterbegin",
          `<p style="padding:16px;background:#dff4e7">${ok ? "PASS render error shows safe recovery" : "FAILED render recovery"}</p>`,
        );
      } else if (++tries > 100) {
        clearInterval(poll);
        document.body.insertAdjacentHTML(
          "afterbegin",
          "<p>FAILED render recovery remained blank</p>",
        );
      }
      return;
    }
    if (
      params.has("initial-failure") &&
      initialRetryRequests === null &&
      document.querySelector('[role="alert"]')
    ) {
      initialRetryRequests = requests.length;
      [...document.querySelectorAll("button")]
        .find((button) => button.textContent === "Refresh")
        .click();
      return;
    }
    if (!document.getElementById("percent")) {
      if (++tries > 150) {
        document.body.insertAdjacentHTML(
          "beforeend",
          "<pre>FAILED chart did not load</pre>",
        );
        clearInterval(poll);
      }
      return;
    }
    clearInterval(poll);
    let count = 0;
    const check = (ok, message) => {
      if (!ok) throw Error(message);
      count++;
    };
    const waitForLayout = async (ready) => {
      const deadline = performance.now() + 3000;
      while (!ready()) {
        if (performance.now() >= deadline) return false;
        await new Promise((resolve) => setTimeout(resolve, 25));
      }
      return true;
    };
    try {
      const $ = (id) => document.getElementById(id);
      const reloaded = sessionStorage.getItem("fictional.reload-check") === "ready";
      if (!reloaded) {
        check(
          $("amounts").getAttribute("aria-pressed") === "true" &&
            $("percent").getAttribute("aria-pressed") === "false" &&
            $("chart").querySelector("svg")?.getAttribute("aria-label")?.includes("Amounts in " + currency) &&
            document.querySelector(".app-nav select").textContent.includes("1 234,56 EUR"),
          "A fresh login shows amounts in the chart and plan selector",
        );
      }
      if (params.has("progress")) {
        $("categories").click();
        updating = true;
        const chooser = document.querySelector(".app-nav select");
        check(chooser.labels[0]?.textContent.trim().startsWith("Plan"), "The chooser has a plan label");
        const refresh = [...document.querySelectorAll("button")].find((b) => b.textContent === "Refresh");
        refresh.click();
        await waitForLayout(() => document.querySelector('[role="progressbar"][aria-valuenow="53"]'));
        const indicator = document.querySelector('[role="progressbar"]');
        check(refresh.disabled && !chooser.disabled, "Only the pending refresh is disabled");
        check(indicator?.getAttribute("aria-valuetext") === "53 of 108 months loaded", "Exact spending progress");
        check(document.querySelectorAll(".progress-months .loaded").length === 53, "One filled mark per loaded month");
        check(document.querySelectorAll(".progress-years .complete").length === 4, "Four complete years");
        check(document.documentElement.scrollWidth <= innerWidth + 1, "Progress fits the viewport");
        if (params.has("hold")) return;
        $("percent").click();
        check($("percent").getAttribute("aria-pressed") === "true", "The saved chart stays interactive");
        check(await waitForLayout(() => !chooser.textContent.includes("EUR")), "The chooser hides amounts during refresh");
        resumeMonths();
        await waitForLayout(() => !refresh.disabled);
        check(!refresh.disabled && !indicator.isConnected && $("percent").getAttribute("aria-pressed") === "true", "Finishing keeps the current view");
        document.documentElement.dataset.checkResult = "PASS spending progress and saved view";
        return;
      }
      if (["shared-cache", "disconnect-peer", "account-switch", "other-account"]
        .some((key) => params.has(key))) {
        check(savedMonths().length === 108, "Loaded shared spending cache");
        if (params.has("disconnect-peer")) {
          [...document.querySelectorAll("button")].find((b) => b.textContent === "Disconnect and clear data").click();
        } else if (params.has("other-account")) {
          check(requests.filter((r) => r.url.includes("/months/")).length === 108,
            "Another account must fetch its own months");
          document.documentElement.dataset.checkResult = "PASS independent account";
        } else {
          document.documentElement.dataset.checkResult = "PASS shared browser cache and cross-tab logout";
        }
        return;
      }
      if (params.has("reconnect")) {
        const returning = sessionStorage.getItem("fictional.reconnect") === "connected";
        const months = requests.filter((r) => r.url.includes("/months/"));
        check(location.pathname === "/app" && !location.hash, "Dashboard URL after authorization");
        check(savedMonths().length === 108, "Nine years stored");
        if (returning) {
          const expected = ["2026-11-01", "2026-12-01"];
          if (modified) expected.unshift("2020-06-01");
          check(months.map((r) => r.url.slice(-10)).sort().join() === expected.join(),
            "Only recent months and changed totals fetched after reconnect");
          check(requests.some((r) => r.url.endsWith("/user")) && requests.some((r) => r.url.endsWith("/plans")), "Fresh account and plan check");
          const notice = document.querySelector(".history-notice");
          if (modified) {
            check(notice?.textContent.includes("105 months") && notice.textContent.includes("Refresh"),
              "The saved history notice explains how to check for category edits");
            check(document.documentElement.scrollWidth <= innerWidth + 1, "Saved history fits the viewport");
            document.querySelector(".refresh-plan").click();
            check(await waitForLayout(() => !document.querySelector(".history-notice") && !document.querySelector(".refresh-plan").disabled),
              "Refresh replaces saved categories");
            const fetched = requests.filter((r) => r.url.includes("/months/"));
            check(fetched.length === 108 && new Set(fetched.map((r) => r.url)).size === 108,
              "Refresh verifies all remaining months exactly once");
          } else check(!notice, "Unchanged plans do not need a saved history notice");
        }
        sessionStorage.setItem("fictional.clock-start", String(started - 3 * 3600000));
        sessionStorage.setItem("fictional.reconnect", returning ? "clear" : "expired");
        reloadFixture();
        return;
      }
      const selectedYears = () => [...document.querySelectorAll("[data-year]")].filter((input) => input.checked);
      if (params.has("comparison")) {
        const rows = () => [...$("comparison-rows").rows];
        const names = () => rows().map((row) => row.querySelector("th").childNodes[0].textContent);
        const choose = (id, value) => {
          $(id).value = String(value);
          $(id).dispatchEvent(new Event("change", { bubbles: true }));
        };
        const apiCalls = requests.length;
        check(document.querySelector("a").classList.contains("skip"), "Keyboard navigation reaches the comparison skip link first");
        check($("comparison-from").value === "2025" && $("comparison-to").value === "2026", "Comparison defaults to the last displayed pair");
        check(!$("comparison-warning").hidden, "Partial comparisons are labelled");
        $("percent").click();
        $("categories").click();
        check(names().join("|") === "🏡 Home|✈️ Travel|🍎 Food|Refund", "Table always ranks absolute share changes and keeps money hidden");
        check(!$("comparison-order") && !document.querySelector(".changes-overview") && !$("comparison-note"), "The table has no order selector or separate changes summary");
        check($("comparison-totals").getBoundingClientRect().bottom <= document.querySelector(".comparison-scroll").getBoundingClientRect().bottom + 1, "The comparison total is not clipped by its container");
        check(rows()[0].cells[3].textContent === "+19.1 pp", "Share changes use percentage points");
        check(rows()[1].cells[3].textContent === "-11.7 pp", "Large decreases rank ahead of smaller share changes");
        check($("comparison-totals").rows[0].cells[3].textContent.includes("-2.9%"), "Table totals distinguish overall growth from share changes");
        $("amounts").click();
        check(rows()[0].cells[1].textContent === "€12,000.00" && rows()[0].cells[2].textContent === "€19,200.00", "Table uses the same annual amounts as the chart");
        check(rows()[0].cells[3].textContent.startsWith("+€7,200.00"), "Table computes the money difference");
        check(rows()[3].cells[2].textContent === "-€2,400.00", "Refund-only categories remain visible in the table");
        check(![...$("chart").querySelectorAll(".node")].some((node) => node.getAttribute("aria-label").startsWith("Refund")), "Refund-only categories do not get positive ribbons");
        const chartOrder = [...$("chart").querySelectorAll(".node")].map((node) => node.getAttribute("aria-label")).join("|");
        check(names().join("|") === "🏡 Home|✈️ Travel|🍎 Food | €400|Refund | €100", "Table always ranks absolute money changes");
        $("download").click();
        const exported = await csv.text();
        check(exported.indexOf("🏡 Home") < exported.indexOf("🍎 Food") && exported.indexOf("🍎 Food") < exported.indexOf("✈️ Travel"), "Table sorting preserves YNAB CSV order");
        choose("comparison-from", 2023);
        choose("comparison-to", 2025);
        check(rows().every((row) => row.cells[3].firstChild.textContent === "€0.00") && names().join("|") === "🏡 Home|🍎 Food | €400|✈️ Travel|Refund | €100", "Equal changes show zero and keep YNAB order for ties");
        check([...$("chart").querySelectorAll(".node")].map((node) => node.getAttribute("aria-label")).join("|") === chartOrder, "Changing the table pair preserves chart values and order");
        choose("comparison-from", 2024);
        choose("comparison-to", 2026);
        check($("comparison-period").textContent.includes("2 years"), "Nonconsecutive comparisons show their span");
        $("none").click();
        $("percent").click();
        check(rows().length === 0 && $("comparison-totals").textContent === "", "Empty filters clear table values instead of reporting zero spending");
        check(!/\p{Sc}|\bEUR\b/u.test(document.querySelector(".comparison-panel").innerHTML), "Hidden comparison content cannot retain money after mode changes");
        document.querySelector('[data-category="3"]').click();
        check(rows().length === 1 && rows()[0].cells[1].textContent === "—" && rows()[0].cells[2].textContent === "—", "Refund-only totals do not invent category shares");
        check(rows()[0].cells[3].textContent === "—" && !/NaN|Infinity/.test(document.querySelector(".comparison-panel").textContent), "Non-positive totals do not invent share changes");
        $("all").click();
        choose("comparison-from", 2025);
        choose("comparison-to", 2026);
        check(!/\p{Sc}|\bEUR\b/u.test(document.querySelector(".comparison-panel").innerHTML), "All comparison names, values and accessible text keep money hidden");
        check(rows()[3].cells[0].textContent.includes("Refund") || names().includes("Refund"), "Refund shares remain represented");
        $("download").click();
        check(!(await csv.text()).includes("€"), "Percentage CSV remains money-hidden");
        for (const input of document.querySelectorAll("[data-year]"))
          if (input.checked && input.dataset.year !== "2025") input.click();
        check($("comparison-empty").textContent.includes("at least two years") && rows().length === 0, "A single year asks for another selection");
        $("reset").click();
        check($("comparison-from").value === "2025" && $("comparison-to").value === "2026", "Reset restores the default comparison pair");
        $("categories").click();
        check(names().join("|") === "🏡 Home|✈️ Travel|🍎 Food|Refund", "Reset keeps the table sorted by largest changes");
        check(requests.length === apiCalls, "Table controls use no new YNAB requests");
        check(document.documentElement.scrollWidth <= innerWidth + 1, "Comparison does not overflow the viewport");
        if (!params.has("preview")) {
          [...document.querySelectorAll("button")].find((button) => button.textContent === "Disconnect and clear data").click();
          await new Promise((resolve) => setTimeout(resolve, 50));
          check(!document.querySelector(".comparison-panel"), "Disconnect removes the comparison table");
        }
        const banner = document.createElement("p");
        const result = `PASS ${count} comparison assertions · Fictional data`;
        document.documentElement.dataset.checkResult = result;
        banner.textContent = params.has("preview") ? "Fictional data" : result;
        banner.style.cssText = "padding:10px 24px;margin:0;background:#dff4e7;color:#172b44";
        document.body.prepend(banner);
        return;
      }
      if (params.has("storage-failure")) {
        if (!reloaded) {
          check(
            sessionStorage.getItem("sankey-yoy.cache.display").includes('"amounts"'),
            "Amount preference was persisted before storage failed",
          );
          const setItem = Storage.prototype.setItem;
          Storage.prototype.setItem = function (key, value) {
            if (this === sessionStorage && key.startsWith("sankey-yoy.cache."))
              throw new DOMException("Full", "QuotaExceededError");
            return setItem.call(this, key, value);
          };
          $("percent").click();
          await new Promise((resolve) => setTimeout(resolve, 50));
          check(
            !sessionStorage.getItem("sankey-yoy.cache.display"),
            "Failed preference write invalidates the old amount mode",
          );
          check(
            [...document.querySelectorAll('[role="status"]')].some((element) => element.textContent.includes("View changes may not survive")),
            "Storage failure is shown immediately",
          );
          sessionStorage.setItem("fictional.reload-check", "ready");
          reloadFixture();
          return;
        }
        check(
          $("percent").getAttribute("aria-pressed") === "true" &&
            !/\p{Sc}|\b(?:EUR|USD|JPY)\b/u.test(
              $("cards").innerHTML + $("chart").innerHTML +
                $("filters").innerHTML + document.querySelector(".app-nav").innerHTML,
            ),
          "Reload after a failed preference write keeps all amounts hidden",
        );
        check(
          !requests.some((r) => r.url.startsWith("https://api.ynab.com/")),
          "Preference failure preserves the summary cache",
        );
        sessionStorage.removeItem("fictional.reload-check");
        document.body.insertAdjacentHTML("afterbegin", "<p>PASS storage failure and reload keep money hidden</p>");
        return;
      }
      if (initialRetryRequests !== null)
        check(
          requests.length > initialRetryRequests,
          "Refresh recovers the failed initial plan-list request",
        );
      if (reloaded) {
        check(
          $("comparison-from").value === "2023" && $("comparison-to").value === "2025",
          "Reload restores the comparison pair",
        );
        check(
          requests.filter((r) => r.url.startsWith("https://api.ynab.com/"))
            .length === 0,
          "Page reload uses zero YNAB requests",
        );
        check(
          $("percent").getAttribute("aria-pressed") === "true",
          "Reload keeps money hidden",
        );
        check(
          $("categories").getAttribute("aria-pressed") === "true",
          "Reload restores category view",
        );
        check(
          selectedYears().length === 8 && $("cards").children.length === 9 &&
            !document.querySelector('[data-year="2018"]').checked,
          "Reload restores selected years",
        );
        check(
          !document.querySelector('[data-category="2"]').checked,
          "Reload restores category selection by ID",
        );
        check(
          !/€|\bEUR\b/.test(
            document.querySelector(".app-nav").innerHTML +
              $("cards").innerHTML +
              $("chart").innerHTML,
          ),
          "Reload does not reveal amounts or money embedded in plan names",
        );
      }
      $("reset").click();
      $("amounts").click();
      check($("cards").children.length === 9, "All years loaded");
      check(selectedYears().length === 9 && selectedYears().every((input) => input.closest(".year-card")?.querySelector(".amount")), "Each annual total also controls that year's visibility");
      check(!document.querySelector("#year-options") && ![...$("cards").children].some((card) => card.textContent.includes("Jan–Dec")), "Year selection and totals share one block with a single period label");
      check(!document.querySelector(".year-heading") || $("cards").firstElementChild.getBoundingClientRect().top !== $("cards").lastElementChild.getBoundingClientRect().top, "One-row summaries also serve as chart year headings");
      check(
        $("chart").querySelector("svg").getAttribute("aria-label").includes(`Amounts in ${currency}.`),
        "Accessible chart description uses the plan currency",
      );
      await document.fonts.ready;
      const checkSummaries = () => {
        for (const card of $("cards").children) {
          const amount = card.querySelector(".amount"),
            range = document.createRange();
          range.selectNodeContents(amount);
          const text = range.getBoundingClientRect(),
            box = card.getBoundingClientRect();
          check(
            text.left >= box.left - 1 && text.right <= box.right + 1,
            "Annual total fits its cell",
          );
        }
        check(
          document.documentElement.scrollWidth <= innerWidth + 1,
          "No viewport overflow",
        );
      };
      checkSummaries();
      const originalColumns = $("cards").style.gridTemplateColumns;
      const originalWidth = $("chart-scroll").clientWidth;
      $("chart-scroll").style.width = "180px";
      check(
        await waitForLayout(() => $("cards").style.gridTemplateColumns ===
          "repeat(1, minmax(0px, 1fr))" ||
          $("cards").style.gridTemplateColumns === "repeat(1, minmax(0, 1fr))"),
        "Resizing recomputes summary columns",
      );
      checkSummaries();
      $("chart-scroll").style.width = "";
      check(
        await waitForLayout(() => $("chart-scroll").clientWidth === originalWidth &&
          $("cards").style.gridTemplateColumns === originalColumns),
        "Resizing restores the available layout",
      );
      check(
        [...document.querySelectorAll("[data-group]")]
          .map(
            (e) =>
              e.closest("label").querySelector(".swatch").nextElementSibling
                .textContent,
          )
          .join("|") === livingName + "|✈️ Adventures",
        "YNAB group filter order",
      );
      const groupNames = [...$("chart").querySelectorAll(".node")]
        .slice(0, 2)
        .map((e) => e.getAttribute("aria-label").split(",")[0]);
      check(
        groupNames.join("|") === livingName + "|✈️ Adventures",
        "YNAB group order",
      );
      $("categories").click();
      check(
        document.querySelectorAll(".category-name").length === 3,
        "Hidden history preserved and names once",
      );
      const names = [...$("chart").querySelectorAll(".node")]
        .slice(0, 3)
        .map((e) => e.getAttribute("aria-label").split(",")[0]);
      check(
        names.join("|") === "🏡 Home|🍎 Food | €400|✈️ Travel",
        "YNAB category order, independent of spending",
      );
      check(
        [...$("filters").querySelectorAll("[data-category]")]
          .map((e) => e.nextElementSibling.textContent)
          .join("|") === names.join("|"),
        "YNAB filter order",
      );
      $("download").click();
      const amountCSV = await csv.text();
      check(
        amountCSV.indexOf("🏡 Home") < amountCSV.indexOf("🍎 Food") &&
          amountCSV.indexOf("🍎 Food") < amountCSV.indexOf("✈️ Travel"),
        "YNAB CSV order",
      );
      const expand = document.querySelector('[data-expand="0"]');
      expand.click();
      $("percent").click();
      check(
        document.querySelector(".group-name").textContent === "🏡 Living" &&
          expand.getAttribute("aria-label") === "Show or hide categories in 🏡 Living" &&
          expand.getAttribute("aria-expanded") === "true",
        "Percentage mode redacts group names and accessible labels without collapsing them",
      );
      check(
        [...$("cards").querySelectorAll(".amount")]
          .map((e) => e.textContent)
          .join() ===
          "100.0%,200.0%,300.0%,400.0%,500.0%,600.0%,700.0%,800.0%,900.0%",
        "Indexed annual totals",
      );
      checkSummaries();
      await new Promise((resolve) => setTimeout(resolve, 50));
      check(
        document.querySelector(".value").textContent === "28.6%",
        "Category year share",
      );
      check(
        !/€|EUR/.test(
          $("chart").innerHTML +
            $("cards").innerHTML +
            $("filters").innerHTML +
            document.querySelector(".app-nav").innerHTML,
        ),
        "No amounts in percentage DOM",
      );
      $("chart")
        .querySelector(".node")
        .dispatchEvent(
          new PointerEvent("pointerenter", { clientX: 500, clientY: 300 }),
        );
      check(!$("tooltip").innerHTML.includes("€"), "No tooltip amount");
      $("download").click();
      check(csv && !(await csv.text()).includes("€"), "Percentage CSV");
      const exportChart = async () => {
        png = pngSource = null;
        $("export-png").click();
        check(await waitForLayout(() => png?.type === "image/png"), "PNG generated");
        const svg = new DOMParser().parseFromString(await pngSource.text(), "image/svg+xml");
        check(!svg.querySelector("parsererror"), "PNG source is valid SVG");
        const labels = [...svg.querySelectorAll("text")].map((node) => node.textContent);
        return { svg, labels };
      };
      const { svg, labels } = await exportChart();
      check(labels.includes("Sankey YoY for YNAB") && labels.includes("sankey-yoy-for-ynab.chekalsky.com") &&
        svg.querySelector("svg svg path"), "PNG embeds the logo, name and public domain");
      check(labels.includes("🏡 Living") && labels.includes("🍎 Food") && labels.includes("✈️ Travel") &&
        !/\p{Sc}|\b(EUR|JPY)\b|777\.77|Fictional household/u.test(svg.documentElement.textContent),
        "Percentage PNG retains category and group names without amounts or plan identity");
      check(labels.includes("2018 = 100%") && labels.includes("900.0%") && labels.includes("28.6%") &&
        labels.includes("+12.5%") && labels.includes("Partial") && svg.querySelector("path[stroke-dasharray]"),
        "PNG distinguishes shares, indexed totals, changes and partial years");
      const bitmap = await createImageBitmap(png);
      check(bitmap.width >= 9 * 300 && bitmap.height > 0, "Nine years stay readable on mobile and desktop");
      bitmap.close();
      // A late amount-mode export must not finish after the user hides amounts.
      png = null;
      const toBlob = HTMLCanvasElement.prototype.toBlob;
      let finishPNG = null;
      HTMLCanvasElement.prototype.toBlob = function (callback, ...args) {
        return toBlob.call(
          this,
          (blob) => {
            finishPNG = () => callback(blob);
          },
          ...args,
        );
      };
      $("amounts").click();
      $("export-png").click();
      for (let i = 0; i < 80 && !finishPNG; i++)
        await new Promise((resolve) => setTimeout(resolve, 25));
      check(!!finishPNG, "Amount PNG started");
      check((await pngSource.text()).includes(`Net spending (${currency})`), "Amount PNG labels the plan currency");
      $("percent").click();
      finishPNG();
      await new Promise((resolve) => setTimeout(resolve, 50));
      check(
        png === null && $("export-png").textContent === "Export PNG",
        "Hiding amounts cancels pending amount PNG",
      );
      HTMLCanvasElement.prototype.toBlob = toBlob;
      check(
        savedMonths().length === 108 && Object.keys(localStorage).length === 108 &&
          !/fictional-test-token|fictional-user|fictional-plan|Fictional household|€777/.test(JSON.stringify(localStorage)),
        "Only monthly summaries persist across logins",
      );
      check(
        [...requests].every((r) => r.method === "GET"),
        "Read-only requests",
      );
      check(
        document.documentElement.scrollWidth <= innerWidth + 1,
        "No viewport overflow",
      );
      check(
        $("chart-scroll").scrollHeight <= $("chart-scroll").clientHeight + 1,
        "No chart scrolling",
      );
      const firstCategory = document.querySelector('[data-category="0"]');
      firstCategory.click();
      check(
        [...$("chart").querySelectorAll(".node")].slice(0, 2)
          .map((node) => node.getAttribute("aria-label").split(",")[0])
          .join("|") === "🍎 Food|✈️ Travel",
        "Filtering preserves YNAB category order",
      );
      firstCategory.click();
      check(
        [...$("chart").querySelectorAll(".node")].slice(0, 3)
          .map((node) => node.getAttribute("aria-label").split(",")[0])
          .join("|") === "🏡 Home|🍎 Food|✈️ Travel",
        "Re-enabling a category restores its YNAB position",
      );
      const yearInputs = [...document.querySelectorAll("[data-year]")];
      yearInputs.slice(0, -1).forEach((e) => e.click());
      check(selectedYears().length === 1 && $("cards").children.length === 9, "Single year selection keeps excluded years available");
      check(yearInputs[0].closest(".year-card").querySelector(".delta").textContent === "Excluded" && yearInputs[0].closest(".year-card").querySelector(".amount").textContent === "—", "Excluded years do not show misleading totals");
      check($("cards").lastElementChild.querySelector(".amount").textContent === "—" && $("baseline-note").textContent.includes("Select a complete year"), "A partial year alone does not invent an indexed baseline");
      const partial = await exportChart();
      check(partial.labels.includes("No complete year") && partial.labels.includes("Partial") &&
        !partial.svg.querySelector("circle"), "A single partial year has no invented comparison");
      check(
        [...$("chart").querySelectorAll(".node")]
          .map((node) => node.getAttribute("aria-label").split(",")[0])
          .join("|") === "🏡 Home|🍎 Food|✈️ Travel",
        "Changing years preserves YNAB category order",
      );
      checkSummaries();
      yearInputs.at(-1).click();
      check(selectedYears().length === 0 && $("cards").children.length === 9, "Empty selection keeps all year controls available");
      yearInputs[0].focus();
      yearInputs[0].closest(".year-card").click();
      check(selectedYears().length === 1 && yearInputs[0].checked && document.activeElement === yearInputs[0], "Selecting an excluded card preserves its checkbox and keyboard focus");
      check($("cards").firstElementChild.querySelector(".amount").textContent === "100.0%" && $("cards").firstElementChild.querySelector(".delta").textContent === "Baseline", "Re-enabling a complete year restores the 100% baseline");
      yearInputs[2].closest(".year-card").click();
      check($("cards").children[2].querySelector(".delta").textContent.includes("vs 2018 (2 years)"), "Combined year cards compare against the previous selected year");
      $("groups").click();
      const pair = await exportChart();
      check(pair.labels.includes("+200.0%") && pair.labels.includes("85.7%") &&
        !pair.labels.includes("2019") && !pair.labels.includes("Partial") &&
        pair.labels.includes("🏡 Living") && !pair.labels.includes("🍎 Food"),
        "Group PNG compares only the two displayed years, even across a gap");
      $("reset").click();
      check(selectedYears().length === 9, "Reset restores all years");
      checkSummaries();
      if (new URLSearchParams(location.search).has("preview")) {
        const banner = document.createElement("p");
        document.documentElement.dataset.checkResult =
          "PASS " + count + " browser assertions · Fictional data";
        banner.textContent = "Fictional data";
        banner.style.cssText =
          "padding:10px 24px;margin:0;background:#dff4e7;color:#172b44";
        document.body.prepend(banner);
        return;
      }
      if (!reloaded) {
        $("categories").click();
        document.querySelector('[data-category="2"]').click();
        document.querySelector('[data-year="2018"]').click();
        for (const [id, value] of [["comparison-from", "2023"], ["comparison-to", "2025"]]) {
          $(id).value = value;
          $(id).dispatchEvent(new Event("change", { bubbles: true }));
        }
        sessionStorage.setItem("fictional.reload-check", "ready");
        reloadFixture();
        return;
      }
      const beforeRefresh = requests.length;
      [...document.querySelectorAll("button")]
        .find((b) => b.textContent === "Refresh")
        .click();
      for (let i = 0; i < 80; i++) {
        await new Promise((resolve) => setTimeout(resolve, 50));
        if (requests.length > beforeRefresh && document.getElementById("cards"))
          break;
      }
      check(
        requests
          .slice(beforeRefresh)
          .filter((r) => r.url.startsWith("https://api.ynab.com/")).length ===
          1,
        "Unchanged Refresh uses one YNAB request",
      );
      check(
        document.getElementById("cards")?.children.length === 9,
        "Cached view restored after Refresh",
      );
      failNextCheck = true;
      [...document.querySelectorAll("button")]
        .find((b) => b.textContent === "Refresh")
        .click();
      for (let i = 0; i < 80 && !document.querySelector('[role="alert"]'); i++)
        await new Promise((resolve) => setTimeout(resolve, 25));
      check(
        document.getElementById("cards")?.children.length === 9,
        "Refresh failure preserves the last complete chart",
      );
      check(
        document
          .querySelector('[role="alert"]')
          .textContent.includes("The last complete view is still available"),
        "Cached failure state is explicit",
      );
      check(
        $("percent").getAttribute("aria-pressed") === "true" &&
          !/€|\bEUR\b/.test(
            $("chart").innerHTML +
              $("cards").innerHTML +
              document.querySelector(".app-nav").innerHTML,
          ),
        "Refresh failure keeps money hidden",
      );
      const planSelect = document.querySelector(".app-nav select");
      document.querySelector('[data-category="2"]').click();
      document.querySelector('[data-year="2018"]').click();
      planSelect.value = "fictional-second-plan";
      planSelect.dispatchEvent(new Event("change", { bubbles: true }));
      for (let i = 0; i < 80; i++) {
        await new Promise((resolve) => setTimeout(resolve, 25));
        if (
          document.getElementById("cards") &&
          planSelect.value === "fictional-second-plan" &&
          !document.querySelector('[role="alert"]')
        )
          break;
      }
      check(
        $("cards").children.length === 9 &&
          planSelect.value === "fictional-second-plan",
        "Plan switching completes",
      );
      check(
        $("percent").getAttribute("aria-pressed") === "true",
        "Plan switching preserves money-hidden mode",
      );
      check(
        !/€|\$|\bEUR\b/.test(
          document.querySelector(".app-nav").innerHTML +
            $("cards").innerHTML +
            $("chart").innerHTML,
        ),
        "Plan switching does not reveal amounts",
      );
      check(
        savedMonths().length === 216 && selectedYears().length === 9 &&
          document.querySelector('[data-category="2"]').checked,
        "Two plans keep separate monthly data and filter selections",
      );
      document.querySelector('[data-year="2019"]').click();
      const beforeReturn = requests.length;
      const secondChart = $("chart");
      planSelect.value = "fictional-plan";
      planSelect.dispatchEvent(new Event("change", { bubbles: true }));
      check(
        await waitForLayout(() => !secondChart.isConnected && $("chart")?.querySelector("svg")),
        "The original plan renders again",
      );
      check(
        requests.length === beforeReturn && savedMonths().length === 216,
        "Returning to a fresh plan makes zero requests and preserves both caches",
      );
      check(
        !document.querySelector('[data-year="2018"]').checked &&
          document.querySelector('[data-year="2019"]').checked &&
          !document.querySelector('[data-category="2"]').checked &&
          $("percent").getAttribute("aria-pressed") === "true",
        "Returning restores the first plan's filters and keeps amounts hidden",
      );
      const buttons = [...document.querySelectorAll("button")];
      buttons
        .find((b) => b.textContent === "Disconnect and clear data")
        .click();
      await new Promise((r) => setTimeout(r, 50));
      check(
        !sessionStorage.getItem("sankey-yoy.token") &&
          !Object.keys(sessionStorage).some((key) =>
            key.startsWith("sankey-yoy.cache."),
          ) &&
          !document.querySelector("#chart") && !savedMonths().length,
        "Disconnect erases session, browser summaries and chart",
      );
      check(location.pathname === "/" && !location.search, "Disconnect returns home");
      check(document.querySelector('.connect-actions a[href="/example"]')?.textContent === "Try Demo", "The main page links to the public demo");
      sessionStorage.removeItem("fictional.reload-check");
      const banner = document.createElement("p");
      banner.textContent =
        "PASS " + count + " browser assertions, fictional records only";
      banner.style.cssText = "padding:16px;background:#dff4e7;color:#172b44";
      document.body.prepend(banner);
    } catch (error) {
      const banner = document.createElement("pre");
      banner.textContent = "FAILED " + error.message;
      banner.style.cssText = "color:red;padding:20px";
      document.body.prepend(banner);
      throw error;
    }
  }, 100);
})();
