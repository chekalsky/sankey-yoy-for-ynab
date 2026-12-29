import React, { useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  authorize,
  captureCallback,
  clearSession,
  expireSession,
  readToken,
  type Token,
} from "./auth";
import { ApiError } from "./api";
import { type Plan, type ChartData } from "./data";
import { fingerprint, openTabCache, planScope, type TabCache } from "./session-cache";
import { YnabSession, type YearProgress } from "./ynab-session";
import { SpendingProgress } from "./SpendingProgress";
import { pruneMonths } from "./month-cache";
import { ACCOUNT_KEY, canSaveSession, DISCONNECT_KEY } from "./browser-storage";
import { privateLabel } from "./privacy";
import { type SavedView } from "./view";
import { Recovery } from "./Recovery";
import { mountDashboard } from "./dashboard.js";
import markup from "./dashboard.html?raw";
import { exampleData } from "./example";
import "./dashboard.css";
import "./styles.css";

const exampleRoute = location.pathname.replace(/\/$/, "") === "/example";
const callbackError = exampleRoute ? null : captureCallback();
const privacyRoute = location.pathname.replace(/\/$/, "") === "/privacy";
const SOURCE = "https://github.com/chekalsky/sankey-yoy-for-ynab";
function Footer() {
  return (
    <footer className="legal">
      <nav>
        <a href="/privacy">Privacy</a>
        <a href="/example">Demo</a>
        <a href={SOURCE} target="_blank" rel="noopener noreferrer">
          Source
        </a>
        <a href="https://chekalsky.com">Contact</a>
      </nav>
      <p>
        We are not affiliated, associated, or in any way officially connected
        with YNAB or any of its subsidiaries or affiliates. The official YNAB
        website can be found at{" "}
        <a href="https://www.ynab.com">https://www.ynab.com</a>.
      </p>
      <p>
        The names YNAB and You Need A Budget, as well as related names,
        tradenames, marks, trademarks, emblems, and images are registered
        trademarks of YNAB.
      </p>
    </footer>
  );
}
function Privacy() {
  return (
    <main className="document">
      <a href="/">Sankey YoY for YNAB</a>
      <h1>Privacy</h1>
      <p>Last updated 29 December 2026.</p>
      <h2>Purpose and access</h2>
      <p>
        This app compares your category spending across calendar years. It
        requests read-only OAuth access to your YNAB user ID, plan list,
        category groups and categories, monthly category activity, and currency
        settings. Monthly API responses also contain assigned amounts,
        balances, and notes. We discard these unused fields. We do not request
        the transaction register and never write changes to YNAB.
      </p>
      <h2>Local processing and retention</h2>
      <p>
        Your browser communicates directly with api.ynab.com. This tab’s
        sessionStorage holds your access token, pending sign-in request,
        user ID, plan and category details, and view preferences. Your session
        expires within two hours. Closing the tab normally ends the session,
        though your browser may restore it.
      </p>
      <p>
        To speed up your next visit, this browser saves monthly spending
        summaries in localStorage. They include monthly spending totals,
        category IDs, activity amounts and names for categories missing from
        the current list. We use a fingerprint of your YNAB user ID and plan ID
        to match summaries to your account and plan. A second fingerprint
        includes the plan modification time to check for changes.
      </p>
      <p>
        The current and previous calendar months expire one hour after download.
        Older months expire after two days. Each successful login restarts
        that two-day window for unexpired summaries that match the current
        version of a plan you can still access.
        If the plan changed, we can reuse older months with matching spending
        totals until their existing expiry. Use Refresh to check for category
        edits that left those totals unchanged.
      </p>
      <p>
        Closing the tab or letting your session expire keeps these summaries.
        Expired entries are removed when the app next checks the cache.
        Switching plans keeps each plan’s summaries separate. Signing in with
        another YNAB account clears the previous account’s summaries and ends
        its sessions in other tabs.
      </p>
      <p>
        The app does not encrypt the cache. It relies on your browser and
        device protections. If browser storage is full or unavailable, the app
        can keep summaries in this tab or in memory.
      </p>
      <p>
        Cloudflare Pages serves the static application and receives ordinary
        website requests, including network metadata such as an IP address.
        Financial data and access tokens are never sent to the app host.
        Cloudflare currently adds browser network-error reporting headers;
        connectivity reports can include request URLs and timings. The app
        itself includes no analytics, advertising, tracking pixels, or remote
        error reporting. We do not sell your data or pass YNAB data to third
        parties.
      </p>
      <h2>Downloads and deletion</h2>
      <p>
        PNG and CSV files are generated on your device when you request them.
        Amounts mode includes money values. Percentage mode uses category shares
        and indexed year totals, hiding calculated amounts and recognizable
        currency-labelled amounts in names. Plan and category names remain
        visible; unlabelled numbers in names may remain. Downloads remain on
        your device until you delete them.
      </p>
      <p>
        Click “Disconnect and clear data” to erase the app’s session, cached
        summaries and preferences. After your session expires, use “Clear saved
        data” on the connection page. You can also clear this site’s browser
        data, and revoke authorization in{" "}
        <a href="https://app.ynab.com/settings">YNAB Account Settings</a>. For
        privacy or deletion requests,{" "}
        <a href="https://chekalsky.com">contact Ilya Chekalsky</a>. We retain no
        server-side financial records.
      </p>
      <p>
        Before accessing new data types or changing the purpose of processing,
        we will update this policy and request renewed consent.
      </p>
      <Footer />
    </main>
  );
}
function Preview() {
  return (
    <figure
      className="preview"
      aria-label="Fictional demo of category spending across three years"
    >
      <svg viewBox="0 0 640 260" role="img">
        <g fill="#007f86" opacity=".24">
          <path d="M30 50C200 50 200 65 320 65S480 45 600 45V120C480 120 450 140 320 140S180 130 30 130Z" />
          <path
            fill="#b46b00"
            d="M30 140C180 140 200 155 320 155S480 140 600 140V175C480 175 450 195 320 195S180 180 30 180Z"
          />
          <path fill="#c3475c" d="M30 200C180 200 200 215 320 215S480 195 600 195V240C480 240 450 250 320 250S180 235 30 235Z" />
        </g>
        <g fill="#172b44" fontSize="16">
          <text x="30" y="25">
            2023
          </text>
          <text x="310" y="25">
            2024
          </text>
          <text x="580" y="25">
            2025
          </text>
          <text x="45" y="90">
            🏡 Everyday living
          </text>
          <text x="45" y="165">
            🌿 Life &amp; leisure
          </text>
          <text x="45" y="225">🌱 Savings &amp; goals</text>
        </g>
      </svg>
    </figure>
  );
}
function Dashboard({
  data,
  planId,
  cache,
  onPrivacyChange,
  onCacheAvailabilityChange,
}: {
  data: ChartData;
  planId?: string;
  cache?: TabCache;
  onPrivacyChange?: (hidden: boolean) => void;
  onCacheAvailabilityChange?: (available: boolean) => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const host = ref.current!;
    host.innerHTML = markup;
    const viewKey = planScope(planId ?? "") + "view";
    return mountDashboard(host, data, {
      view: cache ? {
        ...cache.read<SavedView>(viewKey),
        display: cache.read("display") === "amounts" ? "amounts" : "percent",
      } : { level: "categories", display: "amounts" },
      save: cache ? (view: SavedView) => {
        cache.write("display", view.display);
        cache.write(viewKey, view);
        onPrivacyChange?.(view.display === "percent");
        onCacheAvailabilityChange?.(cache.available);
      } : undefined,
    });
  }, [data, planId, cache, onPrivacyChange, onCacheAvailabilityChange]);
  return (
    <div className="layout">
      <div className="dashboard-content" ref={ref} />
      <Footer />
    </div>
  );
}
function AppBrand() {
  return (
    <a className="app-brand" href="/">
      <img src="/favicon.svg" width="28" height="28" alt="" />
      <span>Sankey YoY <span>for YNAB</span></span>
    </a>
  );
}

function Example() {
  return (
    <>
      <header className="app-nav example-nav">
        <a className="skip" href="#workspace">Skip to comparison</a>
        <AppBrand />
        <span className="example-label">Fictional household</span>
        <nav><a href="/">Back to app</a><a href="/privacy">Privacy</a></nav>
      </header>
      <Dashboard data={exampleData} />
    </>
  );
}
function App() {
  const [token, setToken] = useState<Token | null>(() => readToken());
  const [hasSavedData, setHasSavedData] = useState(() => pruneMonths());
  const [client, setClient] = useState("");
  const [configReady, setConfigReady] = useState(false);
  const [storageReady] = useState(canSaveSession);
  const [hideAmounts, setHideAmounts] = useState(true);
  const [plans, setPlans] = useState<Plan[]>([]);
  const [planId, setPlanId] = useState("");
  const [error, setError] = useState(callbackError || "");
  const [busy, setBusy] = useState(false);
  const [data, setData] = useState<ChartData | null>(null);
  const [savedMonths, setSavedMonths] = useState(0);
  const [progress, setProgress] = useState<YearProgress[]>([]);
  const [retry, setRetry] = useState(0);
  const session = useRef<YnabSession | null>(null);
  const refreshRequested = useRef(false);
  const [cacheAvailable, setCacheAvailable] = useState(true);
  const [rateLimitUntil, setRateLimitUntil] = useState(0);
  const request = useRef<AbortController | null>(null);
  const loadedPlan = useRef("");
  useEffect(() => {
    const controller = new AbortController();
    fetch("/config.json", { signal: controller.signal, cache: "no-store" })
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((c) => {
        setClient(
          typeof c.clientId === "string" && c.clientId.trim().length >= 8
            ? c.clientId.trim()
            : "",
        );
        setConfigReady(true);
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setConfigReady(true);
          setError("Connection setup is unavailable. Please try again later.");
        }
      });
    return () => controller.abort();
  }, []);
  function endSession(erase: boolean, message = "") {
    request.current?.abort();
    const cleared = erase ? clearSession() : expireSession();
    const cacheCleared = session.current?.cache.clear() ?? true;
    session.current = null;
    refreshRequested.current = false;
    setToken(null);
    setData(null);
    setPlans([]);
    setPlanId("");
    setRateLimitUntil(0);
    loadedPlan.current = "";
    setHideAmounts(true);
    setHasSavedData(pruneMonths());
    setError(
      cleared && cacheCleared
        ? message
        : "Disconnected. Browser storage could not be cleared. Clear this site’s data in your browser settings.",
    );
    setProgress([]);
  }
  useEffect(() => {
    async function onStorage(event: StorageEvent) {
      if (!event.newValue) return;
      if (event.key === DISCONNECT_KEY) endSession(false);
      if (event.key === ACCOUNT_KEY) {
        const active = session.current;
        const account = active?.cache.read<string>("account");
        if (
          account &&
          (await fingerprint(account)) !== event.newValue &&
          active === session.current
        )
          endSession(false, "A different YNAB account connected in another tab.");
      }
    }
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);
  function retryLoading(refresh = false) {
    if (refresh || !planId) refreshRequested.current = true;
    if (planId) setRetry((r) => r + 1);
    else {
      setError("");
      setToken((t) => (t ? { ...t } : null));
    }
  }
  useEffect(() => {
    if (!token) return;
    const id = setTimeout(
      () => {
        endSession(false, "Your YNAB connection has expired. Reconnect to continue.");
      },
      Math.max(0, token.expiresAt - Date.now() - 30000),
    );
    return () => clearTimeout(id);
  }, [token]);
  useEffect(() => {
    if (!rateLimitUntil) return;
    const timer = setTimeout(
      () => setRateLimitUntil(0),
      Math.max(0, rateLimitUntil - Date.now()),
    );
    return () => clearTimeout(timer);
  }, [rateLimitUntil]);
  useEffect(() => {
    if (!token || privacyRoute) return;
    const controller = new AbortController();
    request.current = controller;
    setBusy(true);
    async function connect() {
      const cache = await openTabCache(token!);
      if (controller.signal.aborted) return;
      const connection = new YnabSession(token!.accessToken, cache);
      session.current = connection;
      let display = cache.read<string>("display");
      if (display !== "amounts" && display !== "percent") {
        // A missing preference on a returning tab can mean a failed save.
        // Only show amounts by default on a fresh authorization.
        const fresh = display === null && !cache.read("catalog") && cache.available;
        display = fresh ? "amounts" : "percent";
        cache.write("display", display);
      }
      setHideAmounts(display === "percent");
      const refreshing = refreshRequested.current;
      refreshRequested.current = false;
      const result = await connection.catalog(controller.signal, refreshing);
      if (controller.signal.aborted) return;
      setPlans(result.plans);
      const selected = connection.selectedPlan();
      setPlanId(
        result.plans.some((p) => p.id === selected)
          ? selected!
          : result.defaultPlanId,
      );
      setCacheAvailable(cache.available);
      if (!result.plans.length)
        setError("No accessible YNAB plans were found.");
    }
    connect()
      .catch((e) => {
        if (controller.signal.aborted) return;
        if (e instanceof ApiError && e.status === 401) return endSession(false, e.message);
        if (e instanceof ApiError && e.status === 429)
          setRateLimitUntil(e.retryAt);
        setError(e.message);
      })
      .finally(() => {
        if (!controller.signal.aborted) setBusy(false);
      });
    return () => controller.abort();
  }, [token]);
  useEffect(() => {
    if (
      !token ||
      !planId ||
      !session.current ||
      privacyRoute
    )
      return;
    const controller = new AbortController();
    request.current = controller;
    const connection = session.current;
    const refreshing = refreshRequested.current;
    refreshRequested.current = false;
    if (loadedPlan.current !== planId) setData(null);
    setError("");
    setBusy(true);
    setProgress([]);
    connection
      .load(planId, controller.signal, setProgress, refreshing)
      .then((result) => {
        if (controller.signal.aborted) return;
        loadedPlan.current = planId;
        setData(result.data);
        setSavedMonths(result.monthsFromEarlierRevision);
        setPlans(result.catalog.plans);
        setCacheAvailable(result.cacheAvailable);
      })
      .catch((e) => {
        if (controller.signal.aborted) return;
        if (refreshing) refreshRequested.current = true;
        if (e instanceof ApiError && e.status === 401) return endSession(false, e.message);
        if (e instanceof ApiError && e.status === 429)
          setRateLimitUntil(e.retryAt);
        setError(e.message);
      })
      .finally(() => {
        if (!controller.signal.aborted) setBusy(false);
      });
    return () => controller.abort();
  }, [token, planId, retry]);
  if (privacyRoute) return <Privacy />;
  if (!token)
    return (
      <>
        <main className="connect">
          <div className="landing-brand">
            <AppBrand />
            <a href="https://api.ynab.com">
              <img
                src="/works-with-ynab.svg"
                alt="Works with YNAB"
                height="40"
              />
            </a>
          </div>
          <h1>Explore how your spending changed over the years.</h1>
          <p>
            Compare your spending categories across years. Your data stays in
            your browser and is never uploaded anywhere.
          </p>
          <Preview />
          {error && (
            <p role="alert" className="message">
              {error}
            </p>
          )}
          <div className="connect-actions">
            <button
              className="primary"
              disabled={!client || !storageReady}
              onClick={() => {
                try {
                  authorize(client);
                } catch {
                  setError(
                    "Browser session storage is required to connect securely.",
                  );
                }
              }}
            >
              {configReady ? "Connect to YNAB" : "Connecting…"}
            </button>
            <a className="example-link" href="/example">Try Demo</a>
            {hasSavedData && (
              <button onClick={() => endSession(true)}>Clear saved data</button>
            )}
          </div>
          <p className="fine">
            Read-only access. Your data is cached in this browser for up to 2
            days to avoid rate-limiting from YNAB. Click "Disconnect" anytime
            to forget all data.{" "}
            <a href="/privacy">Privacy</a>
          </p>
          {!storageReady && (
            <p className="message" role="status">
              Browser session storage is unavailable. Allow storage for this
              site to connect securely. No YNAB data has been requested.
            </p>
          )}
        </main>
        <Footer />
      </>
    );
  return (
    <>
      <header className="app-nav">
        {data && <a className="skip" href="#workspace">Skip to comparison</a>}
        <AppBrand />
        <label className="plan-chooser">
          <span>Plan</span>
          <select
            disabled={!plans.length}
            value={planId}
            onChange={(e) => {
              request.current?.abort();
              setData(null);
              setProgress([]);
              setPlanId(e.target.value);
            }}
          >
            {!plans.length && <option value="">{busy ? "Loading plans…" : "No plan selected"}</option>}
            {plans.map((plan) => (
              <option key={plan.id} value={plan.id}>
                {privateLabel(plan.name, hideAmounts)}
              </option>
            ))}
          </select>
          <svg className="icon" viewBox="0 0 16 16" aria-hidden="true">
            <path d="m3.5 6 4.5 4.5L12.5 6" />
          </svg>
        </label>
        <button
          className="refresh-plan"
          onClick={() => retryLoading(true)}
          disabled={busy || rateLimitUntil > Date.now()}
        >
          <svg className="icon" viewBox="0 0 20 20" aria-hidden="true">
            <path d="M17 3v5h-5M3 17v-5h5M3.3 7A7.2 7.2 0 0 1 17 8M3 12a7.2 7.2 0 0 0 13.7 1" />
          </svg>
          Refresh
        </button>
        <nav aria-label="Account">
          <a href="/privacy">Privacy</a>
          <button onClick={() => endSession(true)}>
            <svg className="icon" viewBox="0 0 20 20" aria-hidden="true">
              <path d="M8 3H4a1 1 0 0 0-1 1v12a1 1 0 0 0 1 1h4m6-11 4 4-4 4M8 10h10" />
            </svg>
            Disconnect and clear data
          </button>
        </nav>
      </header>
      {error && (
        <div className="loading">
          <p role="alert">
            {error}
            {data ? " The last complete view is still available below." : ""}
          </p>
          <button
            disabled={busy || rateLimitUntil > Date.now()}
            onClick={() => retryLoading()}
          >
            Resume loading
          </button>
        </div>
      )}
      {busy && <SpendingProgress years={progress} refreshing={!!data} />}
      {data && (
        <>
          {savedMonths > 0 && !busy && (
            <p className="history-notice" role="status">
              Using saved categories for {savedMonths} {savedMonths === 1 ? "month" : "months"} with
              matching spending totals. Select <strong>Refresh</strong> to check for category changes.
            </p>
          )}
          {!cacheAvailable && (
            <div className="loading">
              <p className="message" role="status">
                Browser storage is unavailable or full. View changes may not
                survive a reload; reloading may use more YNAB requests.
              </p>
            </div>
          )}
          {session.current && (
            <Dashboard
              data={data}
              planId={planId}
              cache={session.current.cache}
              onPrivacyChange={setHideAmounts}
              onCacheAvailabilityChange={setCacheAvailable}
            />
          )}
        </>
      )}
      {!data && <Footer />}
    </>
  );
}
createRoot(document.getElementById("root")!).render(
  <Recovery>
    {exampleRoute ? <Example /> : <App />}
  </Recovery>,
);
