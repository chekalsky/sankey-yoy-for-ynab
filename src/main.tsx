import React, { useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  authorize,
  captureCallback,
  clearSession,
  readToken,
  type Token,
  acceptsPrivacy,
  acceptPrivacy,
} from "./auth";
import { ApiError } from "./api";
import { type Plan, type ChartData } from "./data";
import { openTabCache } from "./session-cache";
import { YnabSession } from "./ynab-session";
import { TabCache } from "./session-cache";
import { canSaveSession } from "./browser-storage";
import { privateLabel } from "./privacy";
import { type SavedView } from "./view";
import { Recovery } from "./Recovery";
import { mountDashboard } from "./dashboard.js";
import markup from "./dashboard.html?raw";
import "./dashboard.css";
import "./styles.css";

const callbackError = captureCallback();
const privacyRoute = location.pathname.replace(/\/$/, "") === "/privacy";
const SOURCE = "https://github.com/chekalsky/sankey-yoy-for-ynab";
function Footer() {
  return (
    <footer className="legal">
      <nav>
        <a href="/privacy">Privacy</a>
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
      <p>Last updated 12 December 2026.</p>
      <h2>Purpose and access</h2>
      <p>
        This app compares your category spending across calendar years. It
        requests read-only OAuth access to your plan list, category groups and
        categories, monthly category activity, and currency settings. Monthly
        API responses also contain assigned amounts, balances, and notes. We
        discard these unused fields. We do not request the transaction register
        or write changes to YNAB.
      </p>
      <h2>Local processing and retention</h2>
      <p>
        Your browser communicates directly with api.ynab.com. Financial
        summaries and the plan list are cached in this tab’s sessionStorage,
        alongside the short-lived access token and pending OAuth state.
        Reloading reuses these summaries without requesting them again. Use
        Refresh to check for changes in YNAB. A changed plan is reloaded so
        historical edits and recategorization are included. Cached spending is
        cleared when you switch plans, disconnect, or the authorization expires
        within two hours. Closing the tab normally ends its session; browser
        session restore can retain sessionStorage until it expires. Financial
        summaries are never saved in localStorage, cookies, or a server
        database. Your selected years, category IDs, view level, and amount or
        percentage mode are remembered only in the same tab. Cache contents are
        not encrypted by this app; they rely on your browser and device
        protections. If storage is full or unavailable after connecting,
        summaries stay in memory.
      </p>
      <p>
        Cloudflare Pages serves the static application and receives ordinary
        website requests, including network metadata such as an IP address.
        Financial data and access tokens are not sent to the app host.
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
        Use “Disconnect and clear data” to erase the app’s session, cached
        summaries, and in-memory records. You can also clear this site’s browser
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
      aria-label="Fictional example of category spending across three years"
    >
      <figcaption>Example with fictional data</figcaption>
      <svg viewBox="0 0 640 230" role="img">
        <g fill="#007f86" opacity=".24">
          <path d="M30 50C200 50 200 65 320 65S480 45 600 45V120C480 120 450 140 320 140S180 130 30 130Z" />
          <path
            fill="#b46b00"
            d="M30 160C180 160 200 165 320 165S480 160 600 160V190C480 190 450 205 320 205S180 200 30 200Z"
          />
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
            🏡 Home
          </text>
          <text x="45" y="180">
            🍎 Food
          </text>
        </g>
      </svg>
    </figure>
  );
}
function Dashboard({
  data,
  cache,
  onPrivacyChange,
  onCacheAvailabilityChange,
}: {
  data: ChartData;
  cache: TabCache;
  onPrivacyChange: (hidden: boolean) => void;
  onCacheAvailabilityChange: (available: boolean) => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const host = ref.current!;
    host.innerHTML = markup;
    return mountDashboard(host, data, {
      view: {
        ...cache.read<SavedView>("plan.view"),
        display: cache.read("display") === "amounts" ? "amounts" : "percent",
      },
      save: (view: SavedView) => {
        cache.write("display", view.display);
        cache.write("plan.view", view);
        onPrivacyChange(view.display === "percent");
        onCacheAvailabilityChange(cache.available);
      },
    });
  }, [data, cache, onPrivacyChange, onCacheAvailabilityChange]);
  return <div ref={ref} />;
}
function App() {
  const [token, setToken] = useState<Token | null>(() => readToken());
  const [client, setClient] = useState("");
  const [configReady, setConfigReady] = useState(false);
  const [storageReady] = useState(canSaveSession);
  const [hideAmounts, setHideAmounts] = useState(true);
  const [plans, setPlans] = useState<Plan[]>([]);
  const [planId, setPlanId] = useState("");
  const [error, setError] = useState(callbackError || "");
  const [busy, setBusy] = useState(false);
  const [data, setData] = useState<ChartData | null>(null);
  const [progress, setProgress] = useState<string[]>([]);
  const [retry, setRetry] = useState(0);
  const session = useRef<YnabSession | null>(null);
  const refreshRequested = useRef(false);
  const [checkedAt, setCheckedAt] = useState(0);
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
  function disconnect() {
    request.current?.abort();
    const cleared = clearSession();
    const cacheCleared = session.current?.cache.clear() ?? true;
    session.current = null;
    refreshRequested.current = false;
    setToken(null);
    setData(null);
    setPlans([]);
    setPlanId("");
    setCheckedAt(0);
    setRateLimitUntil(0);
    loadedPlan.current = "";
    setHideAmounts(true);
    setError(
      cleared && cacheCleared
        ? ""
        : "Disconnected. Browser storage could not be cleared. Clear this site’s data in your browser settings.",
    );
    setProgress([]);
  }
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
        disconnect();
        setError("Your YNAB connection expired. Connect again to continue.");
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
    if (!token || !acceptsPrivacy(token) || privacyRoute) return;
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
        display = "percent";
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
        if (e instanceof ApiError && e.status === 401) disconnect();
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
      !acceptsPrivacy(token) ||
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
        setPlans(result.catalog.plans);
        setCheckedAt(result.checkedAt);
        setCacheAvailable(result.cacheAvailable);
      })
      .catch((e) => {
        if (controller.signal.aborted) return;
        if (refreshing) refreshRequested.current = true;
        if (e instanceof ApiError && e.status === 401) disconnect();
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
  if (token && !acceptsPrivacy(token))
    return (
      <>
        <main className="document privacy-update">
          <a href="/">Sankey YoY for YNAB</a>
          <h1>Keep comparisons in this tab.</h1>
          <p>
            The updated app can reuse your summaries when you reload. The cache
            and view settings stay in this tab until authorization expires, you
            disconnect, or the tab session ends. Nothing is sent to our server.
          </p>
          <p>
            <a href="/privacy">Read the updated privacy policy</a> before
            continuing. We won’t request or display your YNAB data until you
            continue.
          </p>
          <div className="recovery-actions">
            <button
              className="primary"
              onClick={() => setToken(acceptPrivacy(token))}
            >
              Continue with tab cache
            </button>
            <button onClick={disconnect}>Disconnect and clear data</button>
          </div>
        </main>
        <Footer />
      </>
    );
  if (!token)
    return (
      <>
        <main className="connect">
          <div className="landing-brand">
            <a className="brand" href="/">
              Sankey YoY for YNAB
            </a>
            <a href="https://api.ynab.com">
              <img
                src="/works-with-ynab.svg"
                alt="Works with YNAB"
                height="40"
              />
            </a>
          </div>
          <h1>See how your spending changes over the years.</h1>
          <p>
            Compare your categories across calendar years. Your browser reads
            your YNAB plan and builds the chart locally.
          </p>
          <Preview />
          {error && (
            <p role="alert" className="message">
              {error}
            </p>
          )}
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
            {configReady ? "Connect to YNAB" : "Loading connection…"}
          </button>
          <p className="fine">
            Read-only access. Summaries are cached only in this tab until
            authorization expires or you disconnect.{" "}
            <a href="/privacy">Privacy</a>
          </p>
          {!storageReady && (
            <p className="message" role="status">
              Browser session storage is unavailable. Allow storage for this
              site to connect securely. No YNAB data has been requested.
            </p>
          )}
          {configReady && !client && (
            <p className="message">
              YNAB connection is being configured. Please check back soon.
            </p>
          )}
        </main>
        <Footer />
      </>
    );
  return (
    <>
      <header className="app-nav">
        <a href="/">Sankey YoY for YNAB</a>
        <label>
          Plan{" "}
          <select
            value={planId}
            onChange={(e) => {
              request.current?.abort();
              setData(null);
              setPlanId(e.target.value);
            }}
          >
            {plans.map((plan) => (
              <option key={plan.id} value={plan.id}>
                {privateLabel(plan.name, hideAmounts)}
              </option>
            ))}
          </select>
        </label>
        <nav>
          <a href="/privacy">Privacy</a>
          <button
            onClick={() => retryLoading(true)}
            disabled={busy || rateLimitUntil > Date.now()}
          >
            Refresh
          </button>
          <button onClick={disconnect}>Disconnect and clear data</button>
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
      {busy && (
        <section className="loading" role="status">
          <p>
            {data
              ? "Checking for changes… Your saved view remains available."
              : "Loading annual category summaries…"}
          </p>
          <ul>
            {progress.map((p) => (
              <li key={p}>{p}</li>
            ))}
          </ul>
        </section>
      )}
      {data && (
        <>
          <p className="cache-status" role="status">
            {cacheAvailable
              ? `${busy || error ? "Showing saved data" : "Saved in this tab"} · Checked ${new Date(checkedAt).toLocaleString([], { dateStyle: "medium", timeStyle: "short" })}. Refresh to check YNAB for changes.`
              : "Browser storage is unavailable or full. View changes may not survive a reload; reloading may use more YNAB requests."}
          </p>
          {session.current && (
            <Dashboard
              data={data}
              cache={session.current.cache}
              onPrivacyChange={setHideAmounts}
              onCacheAvailabilityChange={setCacheAvailable}
            />
          )}
        </>
      )}
      <Footer />
    </>
  );
}
createRoot(document.getElementById("root")!).render(
  <Recovery>
    <App />
  </Recovery>,
);
