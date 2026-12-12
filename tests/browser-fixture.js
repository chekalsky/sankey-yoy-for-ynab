(() => {
  const params = new URLSearchParams(location.search);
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
      if (
        document.body.textContent.includes(
          "Browser session storage is unavailable",
        )
      ) {
        clearInterval(timer);
        const connect = [...document.querySelectorAll("button")].find(
          (button) => button.textContent === "Connect to YNAB",
        );
        const ok =
          connect?.disabled &&
          !calls.some((url) => url.includes("api.ynab.com"));
        document.body.insertAdjacentHTML(
          "afterbegin",
          `<p style="padding:16px;background:#dff4e7">${ok ? "PASS blocked storage shows recovery without YNAB requests" : "FAILED blocked storage"}</p>`,
        );
      } else if (++attempts > 100) {
        clearInterval(timer);
        document.body.insertAdjacentHTML(
          "afterbegin",
          "<p>FAILED blocked storage left a blank page</p>",
        );
      }
    }, 100);
    return;
  }
  const localStorageKeysBefore = Object.keys(localStorage).sort().join("|");
  const requests = [];
  let png = null,
    csv = null;
  const original = URL.createObjectURL;
  URL.createObjectURL = function (blob) {
    if (blob.type === "image/png") png = blob;
    if (blob.type.startsWith("text/csv")) csv = blob;
    return original.call(URL, blob);
  };
  HTMLAnchorElement.prototype.click = function () {};
  if (!sessionStorage.getItem("sankey-yoy.token"))
    sessionStorage.setItem(
      "sankey-yoy.token",
      JSON.stringify({
        accessToken: "fictional-test-token",
        expiresAt: Date.now() + 7200000,
        privacyVersion: params.has("renew-consent")
          ? undefined
          : "2026-12-12-tab-cache",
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
  let failNextCheck =
    params.has("initial-failure") &&
    !sessionStorage.getItem("fictional.reload-check");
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
      last_modified_on: "2026-12-01T10:00:00Z",
      currency_format: {
        iso_code: params.has("render-error") ? "invalid-private-value" : currency,
        decimal_digits: 2,
      },
    };
    if (url.endsWith("/plans") && failNextCheck) {
      failNextCheck = false;
      return new Response("{}", { status: 500 });
    }
    if (url.endsWith("/plans"))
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
            Array.from({ length: 12 }, (_, i) => ({
              month: `${y}-${String(i + 1).padStart(2, "0")}-01`,
              deleted: false,
            })),
        ),
      };
    else if (url.includes("/months/")) {
      const month = url.split("/").at(-1),
        factor = Number(month.slice(0, 4)) - 2017;
      data = {
        month: {
          month,
          categories: [...categories]
            .reverse()
            .map((c) => ({ ...c, activity: c.activity * factor })),
        },
      };
    } else throw Error("Unexpected endpoint " + url);
    return new Response(JSON.stringify({ data }), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  };
  let tries = 0;
  let consentChecked = false;
  let initialRetryRequests = null;
  const poll = setInterval(async () => {
    if (params.has("render-error")) {
      if (document.querySelector(".recovery")) {
        clearInterval(poll);
        const ok =
          document.body.textContent.includes("The dashboard could not open") &&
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
    if (document.querySelector(".privacy-update")) {
      if (requests.some((request) => request.url.includes("api.ynab.com")))
        throw Error("Data requested before privacy consent");
      consentChecked = true;
      if (params.has("preview")) {
        clearInterval(poll);
        document.body.insertAdjacentHTML(
          "afterbegin",
          '<p style="padding:16px;background:#dff4e7">PASS renewed consent blocks YNAB requests</p>',
        );
        return;
      }
      [...document.querySelectorAll("button")]
        .find((button) => button.textContent === "Continue with tab cache")
        .click();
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
    let count = consentChecked ? 1 : 0;
    const check = (ok, message) => {
      if (!ok) throw Error(message);
      count++;
    };
    try {
      const $ = (id) => document.getElementById(id);
      const reloaded =
        sessionStorage.getItem("fictional.reload-check") === "ready";
      if (params.has("storage-failure")) {
        if (!reloaded) {
          $("amounts").click();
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
            document.querySelector(".cache-status").textContent.includes("View changes may not survive"),
            "Storage failure is shown immediately",
          );
          sessionStorage.setItem("fictional.reload-check", "ready");
          location.reload();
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
          $("cards").children.length === 8 &&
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
      await new Promise((resolve) => setTimeout(resolve, 100));
      check(
        $("cards").style.gridTemplateColumns ===
          "repeat(1, minmax(0px, 1fr))" ||
          $("cards").style.gridTemplateColumns === "repeat(1, minmax(0, 1fr))",
        "Resizing recomputes summary columns",
      );
      checkSummaries();
      $("chart-scroll").style.width = "";
      await new Promise((resolve) => setTimeout(resolve, 100));
      check(
        $("chart-scroll").clientWidth === originalWidth &&
          $("cards").style.gridTemplateColumns === originalColumns,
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
      $("export-png").click();
      for (let i = 0; i < 80 && !png; i++)
        await new Promise((r) => setTimeout(r, 50));
      check(png?.type === "image/png", "PNG generated");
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
      $("percent").click();
      finishPNG();
      await new Promise((resolve) => setTimeout(resolve, 50));
      check(
        png === null && $("export-png").textContent === "Export PNG",
        "Hiding amounts cancels pending amount PNG",
      );
      HTMLCanvasElement.prototype.toBlob = toBlob;
      check(
        Object.keys(localStorage).sort().join("|") === localStorageKeysBefore,
        "No new localStorage entries",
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
      check($("cards").children.length === 1, "Single year selected");
      check(
        [...$("chart").querySelectorAll(".node")]
          .map((node) => node.getAttribute("aria-label").split(",")[0])
          .join("|") === "🏡 Home|🍎 Food|✈️ Travel",
        "Changing years preserves YNAB category order",
      );
      checkSummaries();
      yearInputs.at(-1).click();
      check($("cards").children.length === 0, "No years selected");
      $("reset").click();
      check($("cards").children.length === 9, "Reset restores all years");
      checkSummaries();
      if (new URLSearchParams(location.search).has("preview")) {
        const banner = document.createElement("p");
        banner.textContent =
          "PASS " + count + " browser assertions · Fictional data";
        banner.style.cssText =
          "padding:10px 24px;margin:0;background:#dff4e7;color:#172b44";
        document.body.prepend(banner);
        return;
      }
      if (!reloaded) {
        $("categories").click();
        document.querySelector('[data-category="2"]').click();
        document.querySelector('[data-year="2018"]').click();
        sessionStorage.setItem("fictional.reload-check", "ready");
        location.reload();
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
          .querySelector(".cache-status")
          .textContent.includes("Showing saved data"),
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
          !document.querySelector("#chart"),
        "Disconnect erases session and chart",
      );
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
