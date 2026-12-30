import assert from "node:assert/strict";
import { spawn, execFileSync } from "node:child_process";
import { once } from "node:events";
import { cpSync, existsSync, mkdtempSync, readFileSync } from "node:fs";
import { rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { preview } from "vite";

const chromePath = [
  process.env.CHROME_PATH,
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/usr/bin/google-chrome",
  "/usr/bin/google-chrome-stable",
  "/usr/bin/chromium",
  "/usr/bin/chromium-browser",
].find((path) => path && existsSync(path));
assert(chromePath, "Install Chrome/Chromium or set CHROME_PATH to its executable.");
assert(existsSync("dist/index.html"), "Run npm run build before npm run test:browser.");

const temporary = mkdtempSync(join(tmpdir(), "sankey-browser-"));
let server, chrome, socket, call;
try {
  const root = join(temporary, "site");
  cpSync("dist", root, { recursive: true });
  execFileSync(process.execPath, ["scripts/browser-fixture.mjs", root]);
  server = await preview({ configFile: false, build: { outDir: root }, preview: { host: "127.0.0.1", port: 0 } });
  const base = `http://127.0.0.1:${server.httpServer.address().port}`;
  chrome = spawn(chromePath, [
    "--headless=new", "--disable-gpu", "--no-first-run", "--no-default-browser-check",
    "--remote-debugging-address=127.0.0.1", "--remote-debugging-port=0",
    `--user-data-dir=${join(temporary, "chrome")}`, "about:blank",
  ], { stdio: ["ignore", "ignore", "pipe"] });
  const endpoint = await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(Error("Chrome did not start within 10 seconds.")), 10000);
    let output = "";
    chrome.stderr.on("data", (chunk) => {
      output += chunk;
      const match = output.match(/DevTools listening on (ws:\/\/[^\s]+)/);
      if (match) { clearTimeout(timer); resolve(match[1]); }
    });
    chrome.once("error", (error) => { clearTimeout(timer); reject(error); });
    chrome.once("exit", (code) => { clearTimeout(timer); reject(Error(`Chrome exited (${code}) before connecting.`)); });
  });
  socket = new WebSocket(endpoint);
  await once(socket, "open", { signal: AbortSignal.timeout(5000) });
  let sequence = 0;
  const pending = new Map();
  socket.addEventListener("message", ({ data }) => {
    const message = JSON.parse(data);
    const task = pending.get(message.id);
    if (!task) return;
    pending.delete(message.id);
    clearTimeout(task.timer);
    if (message.error) task.reject(Error(message.error.message));
    else task.resolve(message.result);
  });
  call = (method, params = {}, sessionId) => new Promise((resolve, reject) => {
    const id = ++sequence;
    const timer = setTimeout(() => { pending.delete(id); reject(Error(`${method} timed out.`)); }, 5000);
    pending.set(id, { resolve, reject, timer });
    socket.send(JSON.stringify({ id, method, params, sessionId }));
  });

  const callback = "#access_token=fictional-route-token&token_type=bearer&expires_in=3600&state=return";
  const routes = new Map([
    ["signed-in", "/?scenario=signed-in"],
    ["signed-out", "/app?scenario=signed-out"],
    ["callback", "/?scenario=callback" + callback],
    ["invalid-callback", "/?scenario=invalid-callback" + callback],
  ]);
  for (const width of [1440, 390]) {
    for (const scenario of ["", "progress", "reconnect", "reconnect&modified", "shared-cache", "account-switch", "initial-failure", "storage-failure", "currency=JPY", "blocked-storage", "render-error", "comparison", "comparison&preview", "runner-failure", "example", "example-blocked-storage", ...routes.keys()]) {
      const { browserContextId } = await call("Target.createBrowserContext");
      try {
        const { targetId } = await call("Target.createTarget", { url: "about:blank", browserContextId });
        const { sessionId } = await call("Target.attachToTarget", { targetId, flatten: true });
        await call("Emulation.setDeviceMetricsOverride", { width, height: width < 600 ? 844 : 900, deviceScaleFactor: 1, mobile: false }, sessionId);
        const example = scenario.startsWith("example");
        const route = routes.get(scenario);
        if (example || route) {
          const fixture = example ? "tests/example-fixture.js" : "tests/routes-fixture.js";
          await call("Page.enable", {}, sessionId);
          await call("Page.addScriptToEvaluateOnNewDocument", { source: readFileSync(fixture, "utf8") }, sessionId);
        }
        const path = route ?? (example
          ? `/example${scenario === "example-blocked-storage" ? "?blocked-storage" : ""}`
          : `/check.html${scenario ? "?" + scenario : ""}`);
        await call("Page.navigate", { url: base + path }, sessionId);
        const deadline = Date.now() + 20000;
        let result;
        while (Date.now() < deadline) {
          try {
            const response = await call("Runtime.evaluate", {
              expression: `document.documentElement.dataset.checkError || document.documentElement.dataset.checkResult || [...(document.body?.children || [])].map(e => e.textContent.trim()).find(text => /^(PASS|FAILED) /.test(text)) || ""`,
              returnByValue: true,
            }, sessionId);
            result = response.result?.value;
            if (result) break;
          } catch (error) {
            // A real reload briefly destroys the execution context being inspected.
            if (!/context|navigat/i.test(error.message)) throw error;
          }
          await delay(100);
        }
        const label = `${width}px · ${scenario || "reload, exports, refresh and disconnect"}`;
        if (scenario === "runner-failure") assert.equal(result, "FAILED Uncaught Error: Fictional uncaught error", label);
        else assert.match(result || "TIMEOUT", /^PASS /, `${label}: ${result || "no result within 20 seconds"}`);
        if (scenario === "shared-cache" || scenario === "account-switch") {
          // A separate tab has its own token and shares the browser cache.
          const switching = scenario === "account-switch";
          const peer = await call("Target.createTarget", {
            url: base + "/check.html?" + (switching ? "other-account" : "disconnect-peer"),
            browserContextId,
          });
          const other = await call("Target.attachToTarget", { targetId: peer.targetId, flatten: true });
          let cleared = false;
          for (let attempt = 0; attempt < 100 && !cleared; attempt++) {
            await delay(100);
            const state = await call("Runtime.evaluate", {
              expression: `!!document.querySelector(".connect") && !document.querySelector("#chart") &&
                !sessionStorage.getItem("sankey-yoy.token") &&
                Object.keys(localStorage).filter(k => k.startsWith("sankey-yoy.")).length === ${switching ? 108 : 0}`,
              returnByValue: true,
            }, sessionId);
            cleared = state.result.value;
            if (cleared && switching) {
              const next = await call("Runtime.evaluate", {
                expression: 'document.documentElement.dataset.checkResult === "PASS independent account"',
                returnByValue: true,
              }, other.sessionId);
              cleared = next.result.value;
            }
          }
          assert(cleared, switching
            ? "A different account must retire the previous tab and retain only its own summaries"
            : "Disconnect in another tab must clear the chart, token and shared summaries");
        }
        if (scenario === "comparison&preview") {
          const setup = await call("Runtime.evaluate", {
            expression: `document.querySelector('.skip').focus(); document.querySelectorAll('a,button,input,select,[tabindex="0"]').length`, returnByValue: true,
          }, sessionId);
          let focusedNodes = 0;
          for (let stop = 0; stop <= setup.result.value; stop++) {
            await call("Input.dispatchKeyEvent", { type: "keyDown", key: "Tab", code: "Tab", windowsVirtualKeyCode: 9 }, sessionId);
            await call("Input.dispatchKeyEvent", { type: "keyUp", key: "Tab", code: "Tab", windowsVirtualKeyCode: 9 }, sessionId);
            const focus = await call("Runtime.evaluate", {
              expression: `(() => { const element = document.activeElement, box = element.getBoundingClientRect(); return { ribbon: element.classList.contains('ribbon'), node: element.classList.contains('node'), outline: parseFloat(getComputedStyle(element).outlineWidth), visible: element.matches(':focus-visible'), inView: box.bottom > 0 && box.top < innerHeight && box.right > 0 && box.left < innerWidth }; })()`, returnByValue: true,
            }, sessionId);
            assert(!focus.result.value.ribbon, `${label}: decorative ribbons must not enter the Tab order`);
            if (focus.result.value.node) {
              focusedNodes++;
              assert(focus.result.value.visible && focus.result.value.inView && focus.result.value.outline >= 2, `${label}: chart nodes need visible keyboard focus inside the viewport`);
            }
          }
          assert(focusedNodes > 0, `${label}: Tab must reach the chart nodes`);
        }
        console.log(`PASS ${label}${scenario === "runner-failure" ? " (uncaught errors detected)" : " · " + result}`);
      } finally {
        await call("Target.disposeBrowserContext", { browserContextId });
      }
    }
  }
} finally {
  if (chrome?.pid && chrome.exitCode === null) {
    const exited = once(chrome, "exit");
    const killTimer = setTimeout(() => chrome.kill("SIGKILL"), 3000);
    if (call && socket?.readyState === WebSocket.OPEN) {
      try { await call("Browser.close"); }
      catch { chrome.kill("SIGTERM"); }
    } else chrome.kill("SIGTERM");
    await exited;
    clearTimeout(killTimer);
  }
  socket?.close();
  if (server) await new Promise((resolve) => server.httpServer.close(resolve));
  // Retry the directory scan if Chrome finishes a late profile write.
  await rm(temporary, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
}
