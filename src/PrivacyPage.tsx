import { useEffect, useState } from "react";
import "./privacy-page.css";

const sections = [
  {
    id: "access",
    title: "Purpose and access",
    body: (
      <>
        <p>
          This app compares your category spending across calendar years. It
          requests <strong>read-only OAuth access</strong> to your YNAB user ID, plan list,
          category groups and categories, monthly category activity, and currency
          settings. Monthly API responses also contain assigned amounts,
          balances, and notes. We discard these unused fields. We do not request
          the transaction register and never write changes to YNAB.
        </p>
      </>
    ),
  },
  {
    id: "storage",
    title: "Storage and retention",
    body: (
      <>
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
          totals until their existing expiry. Use <strong>Refresh</strong> to check for category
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
      </>
    ),
  },
  {
    id: "hosting",
    title: "Hosting and analytics",
    body: (
      <>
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
      </>
    ),
  },
  {
    id: "downloads",
    title: "Downloads",
    body: (
      <>
        <p>
          PNG and CSV files are generated on your device when you request them.
          Amounts mode includes money values. Percentage mode uses category shares
          and indexed year totals, hiding calculated amounts and recognizable
          currency-labelled amounts in names. Plan and category names remain
          visible; unlabelled numbers in names may remain. Downloads remain on
          your device until you delete them.
        </p>
      </>
    ),
  },
  {
    id: "deletion",
    title: "Deletion and consent",
    body: (
      <>
        <p>
          Click “<strong>Disconnect and clear data</strong>” to erase the app’s
          session, cached summaries and preferences. After your session expires,
          use “<strong>Clear saved data</strong>” on the connection page.
          You can also clear this site’s browser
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
      </>
    ),
  },
];

function Contents() {
  const [active, setActive] = useState(sections[0].id);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const targets = sections.map(({ id }) => document.getElementById(id)!).reverse();
    const linkedSection = () => targets.find((target) => target.id === location.hash.slice(1));
    const inset = parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop) || 0;
    linkedSection()?.scrollIntoView({ behavior: "instant" });
    function update() {
      const bottom = window.scrollY + window.innerHeight >= document.documentElement.scrollHeight - 1;
      // Several links may share the same final scroll position on a tall screen.
      const linked = linkedSection();
      if (bottom) {
        setActive(linked && linked.getBoundingClientRect().top >= inset - 1 ? linked.id : targets[0].id);
        return;
      }
      const current = targets.find((target) => target.getBoundingClientRect().top <= inset + 20);
      setActive(current?.id ?? sections[0].id);
    }
    update();
    window.addEventListener("hashchange", update);
    window.addEventListener("scroll", update, { passive: true });
    window.addEventListener("resize", update);
    return () => {
      window.removeEventListener("hashchange", update);
      window.removeEventListener("scroll", update);
      window.removeEventListener("resize", update);
    };
  }, []);

  return (
    <nav className="policy-contents" aria-label="On this page">
      <span>On this page</span>
      <button aria-expanded={open} aria-controls="policy-links" onClick={() => setOpen(!open)}>
        On this page
        <svg className="icon" viewBox="0 0 16 16" aria-hidden="true">
          <path d="m3 6 5 5 5-5" />
        </svg>
      </button>
      <div id="policy-links">
        {sections.map(({ id, title }) => (
          <a key={id} href={`#${id}`} aria-current={active === id ? "location" : undefined}>
            {title}
          </a>
        ))}
      </div>
    </nav>
  );
}

export function PrivacyPage() {
  return (
    <main>
      <div className="policy-intro">
        <h1>Privacy</h1>
        <p>Your browser connects directly to YNAB with read-only access.</p>
        <small>Last updated <time dateTime="2026-12-29">29 December 2026</time></small>
      </div>
      <div className="policy-layout">
        <Contents />
        <article id="policy">
          {sections.map(({ id, title, body }) => (
            <section id={id} key={id}>
              <h2>{title}</h2>
              {body}
            </section>
          ))}
        </article>
      </div>
    </main>
  );
}
