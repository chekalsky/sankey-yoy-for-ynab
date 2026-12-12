import React, { useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  authorize,
  captureCallback,
  clearSession,
  readToken,
  type Token,
} from "./auth";
import { get, loadMonths, ApiError } from "./api";
import {
  eligibleYears,
  chartData,
  type Plan,
  type Group,
  type Month,
  type ChartData,
} from "./data";
import { mountDashboard } from "./dashboard.js";
import markup from "./dashboard.html?raw";
import "./dashboard.css";
import "./styles.css";

const callbackError = captureCallback();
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
        summaries stay in memory until you reload, switch plans, disconnect, or
        close the page. A short-lived access token and pending OAuth state are
        held in this tab’s sessionStorage. The token expires within two hours.
        Financial summaries are never saved in localStorage, cookies, or a
        database.
      </p>
      <p>
        Cloudflare Pages serves the static application and receives ordinary
        website requests, including network metadata such as an IP address.
        Financial data and access tokens are not sent to the app host. We use no
        analytics, advertising, tracking pixels, or remote error reporting. We
        do not sell your data or pass YNAB data to third parties.
      </p>
      <h2>Downloads and deletion</h2>
      <p>
        PNG and CSV files are generated on your device when you request them.
        Amounts mode includes money values. Percentage mode uses category shares
        and indexed year totals, hiding money values including those embedded in
        category names. Downloads remain on your device until you delete them.
      </p>
      <p>
        Use “Disconnect and clear data” to erase the app’s session and in-memory
        records. You can also clear this site’s browser data, and revoke
        authorization in{" "}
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
function Dashboard({ data }: { data: ChartData }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const host = ref.current!;
    host.innerHTML = markup;
    return mountDashboard(host, data);
  }, [data]);
  return <div ref={ref} />;
}
function App() {
  const [token, setToken] = useState<Token | null>(() =>
    location.pathname.startsWith("/privacy") ? null : readToken(),
  );
  const [client, setClient] = useState("");
  const [configReady, setConfigReady] = useState(false);
  const [plans, setPlans] = useState<Plan[]>([]);
  const [planId, setPlanId] = useState("");
  const [error, setError] = useState(callbackError || "");
  const [busy, setBusy] = useState(false);
  const [data, setData] = useState<ChartData | null>(null);
  const [progress, setProgress] = useState<string[]>([]);
  const [retry, setRetry] = useState(0);
  const cache = useRef(new Map<string, Month>());
  const request = useRef<AbortController | null>(null);
  const activePlan = useRef("");
  useEffect(() => {
    const controller = new AbortController();
    fetch("/config.json", { signal: controller.signal, cache: "no-store" })
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((c) => {
        setClient(typeof c.clientId === "string" ? c.clientId : "");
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
    clearSession();
    cache.current.clear();
    setToken(null);
    setData(null);
    setPlans([]);
    setPlanId("");
    activePlan.current = "";
    setError("");
    setProgress([]);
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
    if (!token) return;
    const controller = new AbortController();
    setBusy(true);
    get<{ plans: Plan[]; default_plan?: Plan }>(
      "/plans",
      token.accessToken,
      controller.signal,
    )
      .then((result) => {
        if (controller.signal.aborted) return;
        setPlans(result.plans);
        setPlanId(result.default_plan?.id || result.plans[0]?.id || "");
        if (!result.plans.length)
          setError("No accessible YNAB plans were found.");
      })
      .catch((e) => {
        if (!controller.signal.aborted) setError(e.message);
      })
      .finally(() => {
        if (!controller.signal.aborted) setBusy(false);
      });
    return () => controller.abort();
  }, [token]);
  useEffect(() => {
    if (!token || !planId) return;
    const controller = new AbortController();
    request.current = controller;
    if (activePlan.current !== planId) {
      cache.current.clear();
      activePlan.current = planId;
    }
    setData(null);
    setError("");
    setBusy(true);
    setProgress([]);
    async function load() {
      const plan = plans.find((p) => p.id === planId)!;
      const [categories, index, settings] = await Promise.all([
        get<{ category_groups: Group[] }>(
          `/plans/${planId}/categories`,
          token!.accessToken,
          controller.signal,
        ),
        get<{ months: { month: string; deleted: boolean }[] }>(
          `/plans/${planId}/months`,
          token!.accessToken,
          controller.signal,
        ),
        plan.currency_format
          ? Promise.resolve(null)
          : get<{
              settings: {
                currency_format: NonNullable<Plan["currency_format"]>;
              };
            }>(
              `/plans/${planId}/settings`,
              token!.accessToken,
              controller.signal,
            ),
      ]);
      const now = new Date();
      const available = index.months
        .filter(
          (m) =>
            !m.deleted &&
            m.month <=
              `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-01`,
        )
        .map((m) => m.month);
      const years = eligibleYears(available, now);
      if (!years.length)
        throw new Error(
          "This plan has no complete calendar years yet. The current year becomes available in December.",
        );
      const required = available.filter((id) =>
        years.includes(Number(id.slice(0, 4))),
      );
      function update() {
        setProgress(
          years.map((year) => {
            const ids = required.filter((id) => id.startsWith(String(year)));
            return `${year} · ${ids.filter((id) => cache.current.has(id)).length}/${ids.length} months`;
          }),
        );
      }
      update();
      await loadMonths(
        required,
        cache.current,
        async (id) => {
          const response = await get<{ month: Month }>(
            `/plans/${planId}/months/${id}`,
            token!.accessToken,
            controller.signal,
          );
          return {
            month: response.month.month,
            categories: response.month.categories.map((c) => ({
              id: c.id,
              name: c.name,
              activity: c.activity,
              category_group_id: c.category_group_id,
              category_group_name: c.category_group_name,
              hidden: c.hidden,
              internal: c.internal,
              deleted: c.deleted,
            })),
          };
        },
        update,
        controller.signal,
      );
      if (controller.signal.aborted) return;
      if (required.some((id) => !cache.current.has(id)))
        throw new Error(
          "Some months are missing. Resume loading to complete this view.",
        );
      setData(
        chartData(
          {
            ...plan,
            currency_format:
              plan.currency_format || settings?.settings.currency_format,
          },
          categories.category_groups,
          required.map((id) => cache.current.get(id)!),
          years,
          now,
        ),
      );
    }
    load()
      .catch((e) => {
        if (!controller.signal.aborted) {
          if (e instanceof ApiError && e.status === 401) {
            clearSession();
            setToken(null);
            cache.current.clear();
          }
          setError(e.message);
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setBusy(false);
      });
    return () => controller.abort();
  }, [token, planId, retry, plans]);
  if (location.pathname.replace(/\/$/, "") === "/privacy") return <Privacy />;
  if (!token)
    return (
      <>
        <main className="connect">
          <div className="landing-brand">
            <p className="eyebrow">Sankey YoY for YNAB</p>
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
            disabled={!client}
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
            Connect to YNAB
          </button>
          <p className="fine">
            Read-only access. Financial data stays in this tab.{" "}
            <a href="/privacy">Privacy</a>
          </p>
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
                {plan.name}
              </option>
            ))}
          </select>
        </label>
        <nav>
          <a href="/privacy">Privacy</a>
          <button
            onClick={() => {
              cache.current.clear();
              setRetry((r) => r + 1);
            }}
            disabled={busy}
          >
            Refresh
          </button>
          <button onClick={disconnect}>Disconnect and clear data</button>
        </nav>
      </header>
      {error && (
        <div className="loading">
          <p role="alert">{error}</p>
          <button
            disabled={busy}
            onClick={() =>
              plans.length
                ? setRetry((r) => r + 1)
                : setToken((t) => (t ? { ...t } : null))
            }
          >
            Resume loading
          </button>
        </div>
      )}
      {busy && (
        <section className="loading" role="status">
          <p>Loading annual category summaries…</p>
          <ul>
            {progress.map((p) => (
              <li key={p}>{p}</li>
            ))}
          </ul>
        </section>
      )}
      {data && <Dashboard data={data} />}
      <Footer />
    </>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
