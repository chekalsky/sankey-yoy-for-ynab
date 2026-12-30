import { useState } from "react";
import { annualItems } from "./comparison";
import { exampleData } from "./example";
import { flowNodes, ribbonPath } from "./flow";
import "./landing.css";

// Only the fictional demo feeds this chart, even with an active session.
const years = exampleData.years.slice(-3);
const records = exampleData.records.map((record, id) => ({ ...record, id }));
const groups = annualItems(records, years, new Set(records.map(({ id }) => id)), "groups");
const totals = years.map((_, i) => groups.reduce((sum, group) => sum + group.values[i], 0));
const columns = flowNodes(groups, [0, 1, 2], 0, 7, 116);
const colors = ["#3975df", "#11948d", "#d88b31"];
const euros = new Intl.NumberFormat("en-IE", {
  style: "currency", currency: exampleData.currency, maximumFractionDigits: 0,
});
const amount = (value: number) => euros.format(value / 1000);

function DemoChart() {
  const [selected, setSelected] = useState(years.length - 1);
  return (
    <section className="demo-chart" aria-label="Fictional household spending">
      <div className="demo-years" role="group" aria-label="Show spending by year">
        {years.map((year, i) => (
          <button key={year} aria-pressed={selected === i} onClick={() => setSelected(i)}>
            {year}
            <strong>{amount(totals[i])}</strong>
          </button>
        ))}
      </div>
      <svg viewBox="0 0 360 130" preserveAspectRatio="none" aria-hidden="true">
        {columns.map((nodes, i) => nodes.map((node, j) => {
          const x = 4 + i * 176;
          return (
            <g key={i + "-" + j} fill={colors[j]}>
              {i > 0 && (
                <path d={ribbonPath(columns[i - 1][j], node, x - 172, x - 4)} opacity=".32" />
              )}
              <rect x={x - 4} y={node.y} width="8" height={node.h} rx="2"
                opacity={i === selected ? 1 : .65} />
            </g>
          );
        }))}
      </svg>
      <div aria-live="polite" aria-atomic="true">
        <dl aria-label={`Demo household spending in ${years[selected]}`}>
          {groups.map((group, i) => (
            <div key={group.key}>
              <dt>
                <span style={{ backgroundColor: colors[i] }} />
                {group.name.slice(group.name.indexOf(" ") + 1)}
              </dt>
              <dd>{amount(group.values[selected])}</dd>
            </div>
          ))}
        </dl>
      </div>
    </section>
  );
}

type LandingProps = {
  signedIn: boolean;
  configReady: boolean;
  canConnect: boolean;
  storageReady: boolean;
  error: string;
  onConnect: () => void;
  onClear?: () => void;
};

export function LandingPage({
  signedIn, configReady, canConnect, storageReady, error, onConnect, onClear,
}: LandingProps) {
  return (
    <main className="connect" id="start">
      <div className="landing-intro">
        <div className="landing-copy">
          <h1>See how your spending changes year to year.</h1>
          <p>
            Follow your YNAB categories across years in a Sankey chart.
            Compare amounts and export the results as PNG or CSV to share.
          </p>
          <div className="connect-actions">
            {signedIn ? (
              <a className="primary" href="/app">Open dashboard</a>
            ) : (
              <button className="primary" disabled={!canConnect} onClick={onConnect}>
                {configReady ? "Connect to YNAB" : "Connecting…"}
              </button>
            )}
            <a className="example-link" href="/example">Try Demo</a>
          </div>
          {error && <p role="alert" className="message">{error}</p>}
          {!signedIn && !storageReady && (
            <p className="message" role="status">
              Browser session storage is unavailable. Allow storage for this
              site to connect securely. No YNAB data has been requested.
            </p>
          )}
        </div>
        <DemoChart />
      </div>
      <section className="landing-privacy">
        <svg viewBox="0 0 32 36" aria-hidden="true">
          <path fill="currentColor" d="M16 1Q9 5 2 6v11q0 11 14 18 14-7 14-18V6Q23 5 16 1Z" />
          <path d="m10 17 4 4 8-9" fill="none" stroke="white" strokeWidth="2.5"
            strokeLinecap="round" strokeLinejoin="round" />
        </svg>
        <div>
          <h2>Your financial data stays in your browser.</h2>
          <p className="fine">
            Read-only access. Your data is cached in this browser for up to 2
            days to avoid rate-limiting from YNAB. Click "Disconnect" anytime
            to clear all data from the browser cache.{" "}
            <a href="/privacy">Privacy</a>
          </p>
          {onClear && <button onClick={onClear}>Clear saved data</button>}
        </div>
      </section>
    </main>
  );
}
