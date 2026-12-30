// Exercise the published pages with a fresh browser context for each scenario.
(() => {
  const scenario = new URLSearchParams(location.search).get("scenario");
  const tokenKey = "sankey-yoy.token";
  const token = JSON.stringify({ accessToken: "fictional-route-token", expiresAt: Date.now() + 3600000 });
  if (scenario === "signed-in") sessionStorage.setItem(tokenKey, token);
  if (scenario === "callback")
    sessionStorage.setItem("sankey-yoy.state", JSON.stringify({ value: "return", created: Date.now() }));
  const requests = [];
  window.fetch = async (input) => {
    requests.push(String(input));
    if (input === "/config.json") return Response.json({ clientId: "fictional-route-client" });
    if (scenario === "callback" && String(input).endsWith("/plans"))
      return Response.json({ data: { plans: [] } });
    throw Error("Unexpected request from " + scenario);
  };

  const fail = (message) => { document.documentElement.dataset.checkError = "FAILED " + message; };
  window.addEventListener("error", (event) => fail(event.message));
  window.addEventListener("unhandledrejection", (event) => fail(event.reason?.message));
  function check(condition, message) {
    if (!condition) throw Error(message);
  }
  window.addEventListener("load", async () => {
    const wait = () => new Promise((resolve) => setTimeout(resolve, 25));
    const selector = scenario === "callback" ? ".app-nav" : ".connect-actions .primary";
    for (let i = 0; i < 120 && !document.querySelector(selector); i++) await wait();
    await wait();
    check(document.querySelector(selector), "Missing expected page");
    if (scenario === "callback") {
      check(location.pathname === "/app" && !location.hash && !location.search, "Clean dashboard URL");
      check(requests.some((url) => url.endsWith("/plans")), "Dashboard loads the plan list");
      check(JSON.parse(sessionStorage.getItem(tokenKey))?.accessToken === "fictional-route-token", "Saved callback token");
    } else {
      check(location.pathname === "/" && !location.hash, "Landing URL");
      check(!document.querySelector(".app-nav, #chart") && requests.every((url) => url === "/config.json"),
        "Landing page must not load a personal plan");
      const action = document.querySelector(selector);
      if (scenario === "signed-in") {
        check(action.textContent === "Open dashboard" && action.getAttribute("href") === "/app", "Dashboard link");
        check(sessionStorage.getItem(tokenKey) === token && requests.length === 0, "Session preserved on home");
      } else {
        check(action.textContent === "Connect to YNAB" && !action.disabled && !sessionStorage.getItem(tokenKey),
          "Signed-out visitors can connect");
      }
      if (scenario === "invalid-callback")
        check(document.querySelector('[role="alert"]')?.textContent.includes("verified"), "Rejected callback visible");
      const preview = document.querySelector(".demo-chart");
      const selectedYear = () => preview.querySelector('button[aria-pressed="true"]')?.textContent;
      check(selectedYear()?.startsWith("2025"), "Preview starts on the last year");
      preview.querySelector("button").click();
      await wait();
      check(selectedYear()?.startsWith("2023") &&
        preview.querySelector("dd").textContent === "€23,030", "Preview displays selected fictional group totals");
      check(document.documentElement.scrollWidth <= innerWidth + 1, "Landing page fits the viewport");
    }
    document.documentElement.dataset.checkResult = "PASS " + scenario;
  });
})();
