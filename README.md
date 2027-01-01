# Sankey YoY for YNAB

Compare your YNAB spending across years in a Sankey chart. Follow a category from one year to the next, narrow the view to the things you care about, and export the comparison.

**[Sankey Year over Year](https://tools-for-ynab.chekalsky.com/sankey-yoy) · [Demo](https://tools-for-ynab.chekalsky.com/demo/sankey-yoy) · [Privacy](https://tools-for-ynab.chekalsky.com/privacy)**

The hosted app moved to [Tools for YNAB from Chekalsky](https://tools-for-ynab.chekalsky.com/). Old bookmarks redirect to the corresponding pages. Connect again on the new site because browser sessions, cached data and preferences stay on the original domain.

## Standalone version

The rest of this guide describes the standalone app in this repository.

Open `/example` without connecting to YNAB to explore 12 categories in three groups, five full years, and invented names and amounts. Filters, comparison controls and exports work as in the connected app. The demo does not read or change your tab's authorization, cache or preferences.

The homepage always shows the fictional preview. After you connect, choose **Open dashboard** or bookmark `/app` in the same tab. Opening `/app` without an active session takes you to the homepage, as does disconnecting.

## What you can do

- Compare selected calendar years, using category groups or individual categories.
- Search, include or exclude categories, and quickly exclude savings.
- Keep YNAB’s category order, names and emojis.
- Start in Amounts mode or switch to Percentages. Your choice is remembered within the same authorized tab.
- Inspect values with mouse or keyboard tooltips, and download CSV or PNG files.
- Compare two displayed years in a table with the largest changes first.

The app connects to YNAB with read-only OAuth access. Your browser calculates the comparison and creates downloads locally.

YNAB limits new OAuth apps to 25 token grants for people other than the owner until it approves broader availability. If you hit the hosted app’s connection limit, you can run a local copy with your own OAuth client. [YNAB’s Restricted Mode explanation](https://api.ynab.com/#oauth-restricted-mode).

## Set it up on your computer

You’ll need [Git](https://git-scm.com/downloads), [Node.js](https://nodejs.org/en/download) **22.12 or newer** with npm, and a YNAB account. The project’s `.nvmrc` selects Node 22.

### 1. Download and install

Open a terminal, then run:

```sh
git clone https://github.com/chekalsky/sankey-yoy-for-ynab.git
cd sankey-yoy-for-ynab
npm ci
```

### 2. Create your own YNAB OAuth app

In YNAB, open **Account Settings → Developer Settings → OAuth Applications** and create an application. Use a name such as **Sankey YoY for YNAB (local)**.

Set these options:

| Setting | Value |
| --- | --- |
| Redirect URI | `http://localhost:5173/` |
| Default plan selection | Enabled |
| Privacy policy URL, if requested | Your own published privacy policy for the standalone app |

Use the project’s website or repository URL for its homepage. Keep the callback URL at the site root with the trailing slash. After validating the callback, the app removes the OAuth fragment and opens `/app`.

Copy the **Client ID** from YNAB. This browser app uses the public Client ID; keep the Client Secret out of the project.

[YNAB’s OAuth setup documentation](https://api.ynab.com/#oauth-applications).

### 3. Add the Client ID

Create a file named `config.json` inside the project’s `public` folder. Paste this and replace the example value with your Client ID:

```json
{
  "clientId": "YOUR_PUBLIC_YNAB_CLIENT_ID"
}
```

`public/config.example.json` contains the same template. Your local `public/config.json` is ignored by Git.

### 4. Start the app

```sh
npm run dev -- --port 5173 --strictPort
```

Open **[http://localhost:5173/](http://localhost:5173/)**. Click **Connect to YNAB**, review the authorization on YNAB’s website, and choose your default plan.

Keep the terminal running while you use the app. Press **Ctrl+C** there when you’re finished.

If port 5173 is occupied, stop the other server before retrying. If YNAB rejects the redirect, check that you opened `localhost:5173` and registered that exact address with its trailing slash. `127.0.0.1`, another port, and HTTPS are different callback addresses.

## Privacy

### What the app accesses

YNAB’s authorization can cover all your plans. The app loads **one selected plan at a time**, requesting your YNAB user ID, plan summaries, categories, monthly category activity and currency settings. It does not request the transaction register or write changes to YNAB.

Monthly API responses contain some extra fields. The app discards unused notes, balances, assigned amounts, goals and account details instead of retaining them.

Your browser talks directly to `api.ynab.com`. Financial data and access tokens are not uploaded to the app’s host. The app includes no analytics, advertising, tracking pixels or remote error reporting, and its assets are served locally with the app.

### What stays in your browser

The access token, user ID, plan and category details, and view preferences stay in this tab’s `sessionStorage`. Each plan remembers its own filters and comparison years. The Amounts or Percentages setting applies across plans in the tab. The session expires within two hours. Closing the tab normally ends it, although browsers can restore tab sessions.

Monthly spending summaries survive tab closure and automatic session expiry in this browser’s `localStorage`. They contain monthly spending totals, category IDs and activity amounts, plus labels for historical categories missing from the current list. One fingerprint identifies the account and plan. A second includes the plan modification time when the summary was fetched. The app verifies access with YNAB before reusing summaries after login.

| Calendar month | Cache lifetime |
| --- | --- |
| Current and previous month | 1 hour from download, even if you reconnect |
| Earlier months | 48 hours from download. Login renews unexpired summaries for 48 hours only if they match the current revision of a plan you can still access. |

Switching plans keeps each plan’s summaries separate. Switching, reloading and using Refresh leave existing expiry times unchanged. The app removes expired entries on the next cache check. If YNAB provides no valid modification time, the app skips browser cache reuse for that plan.

When a plan has changed since your last login, the app checks older months against YNAB’s list of monthly spending totals. It fetches fresh details for the current and previous months and any older month whose total changed or cannot be compared. Older summaries with matching totals keep their existing expiry. The dashboard shows how many months used saved categories. **Choose Refresh to check those months for category changes** that left the spending total unchanged.

A new login or Refresh removes summaries for plans you can no longer access. Signing in with a different YNAB account clears the previous account’s summaries and ends its sessions in other tabs.

Cache contents rely on your browser and device protections; the app does not add its own encryption. If cache writes fail, the app uses memory and tells you that reload caching is unavailable.

Click **Disconnect and clear data** to clear the app’s data in this browser. You can also use **Clear saved data** on the connection page after your session expires. To revoke the authorization itself, use **YNAB Account Settings → Authorized Applications**. Downloaded files remain on your computer until you delete them.

### Hosted version and shared exports

Cloudflare serves the hosted app and receives ordinary website request metadata. It currently also adds browser network-error reporting headers; those connectivity reports can include request URLs and timings. This is separate from application analytics. A local copy is served from your computer and still connects to YNAB for authorization and data.

Percentage mode hides calculated money amounts and redacts recognizable currency-labelled amounts in names. **Plan and category names remain visible**, and numbers without a currency label may remain. Review an export before sharing it.

The [standalone privacy page](src/PrivacyPage.tsx) covers retention and deletion.

## How it works

After authorization, the app reads the plan’s category list and month index, fetches monthly category activity, and adds it up locally. Categories are matched by YNAB ID, so a rename does not split their history. Refunds reduce net spending. Hidden categories with spending history remain included; internal and credit-card payment bookkeeping is excluded.

Full past January–December years are selected by default. An incomplete starting year is excluded. The current year becomes available in December and is marked **Partial**. All comparisons use January–December without extrapolating unfinished data. Each year card shows its total and change, and its checkbox includes or excludes that year. Excluded years stay available to select again. When all cards fit on one row, they also serve as the chart's year headings.

The two percentage calculations serve different purposes:

- **Category and group values:** their share of that year’s selected spending. Rent at 20% means it accounts for 20% of the spending currently included for that year.
- **Annual totals:** the first displayed complete year is 100%. A later total of 120% means selected spending is 20% above that baseline.

Change figures compare with the previous displayed year. Undefined percentages show a dash. Negative net spending remains in totals and CSV, but has no positive ribbon width. Amounts use the plan’s currency.

**Export PNG** puts the annual totals above the chart. The percentage between two points shows the change in selected spending between those years. A dashed line leads to a partial year. Ribbon thickness represents spending on the same scale across years, even when the labels show percentages. With one year selected, the PNG uses horizontal bars. Category exports include the group name beneath each category.

The comparison table uses the two years selected in **From year** and **To year**, initially the latest displayed pair. The pair is remembered in the same authorized tab. The table always shows the largest absolute changes first, including decreases. In Amounts mode, changes show the money difference and relative growth. In Percentages mode, category changes show **percentage points**: moving from 20% to 25% of selected spending is +5.0 pp. Year totals still use the baseline above. Refund-only categories remain visible in the table even when they have no positive ribbon. Charts, filters and CSV exports keep YNAB order.

### Loading and YNAB’s request limit

A first load needs one request per eligible month, plus a few setup requests. Months load two at a time and are saved as they finish.

| Action | YNAB requests |
| --- | --- |
| Reload a complete, unexpired view in the same tab | 0 |
| Switch back to a previously loaded plan in the same tab, with no known changes | 0 plus missing or expired months |
| Reconnect to an unchanged plan | Account, plans, categories and month index, plus missing or expired months and currency settings if needed |
| Reconnect to a changed plan | Same setup, plus recent, missing, expired or changed months and any without comparable totals |
| Change years, categories, or display mode; export a file | 0 |
| Refresh an unchanged plan | 1 plus missing or expired months |
| Resume an interrupted load | Missing or expired months only |

For example, after a three-hour gap with 108 eligible months, a change to this month’s spending usually needs four setup requests and two month requests. A changed total in one older month adds one request. On the first visit after upgrading from the previous cache format, a plan that has already changed needs a full download because the old entries cannot be matched safely.

Refresh checks any months still using saved categories from an earlier plan revision. If the plan has changed again, Refresh checks every eligible month. During a failed refresh, the last complete chart stays available and is labelled as saved data.

YNAB allows **200 requests per access token per rolling hour**. The app saves completed months and pauses on a rate-limit response so you can resume later. [YNAB rate limits](https://api.ynab.com/#rate-limiting).

## Development and feedback

Built with React, TypeScript and Vite.

```sh
npm test
npm run build
npm run test:browser
```

Browser checks use fictional data, isolated temporary browser profiles, and a temporary build copy. Install Chrome or Chromium, or set `CHROME_PATH` to its executable. The checks cover reloads, exports, recovery, comparison controls, privacy and keyboard focus at desktop and mobile widths.

### Preview with fictional data

The public `/example` page is included in every build and works without OAuth configuration. Build and run `npm run preview` to open it locally.

After building, generate the local preview pages and start the server:

```sh
node scripts/browser-fixture.mjs
npm run preview
```

Open `/preview.html` at the address printed by Vite. `/reload-check.html` runs the full interactive regression. These diagnostic pages intercept API calls with fictional data; `/preview.html` labels the fictional data while regression pages report PASS or FAILED. Never deploy diagnostic pages; run `npm run build` again to remove them from `dist`. The public `/example` page stays in the build.

### Deployment

The hosted deployment replaces the standalone redirect rules with `deploy/_redirects` after testing. Remove the redirect step in a fork to host the standalone app. Local builds keep `public/_redirects`.

GitHub Actions runs the checks and deploys to Cloudflare Pages on pushes to `main`. Configure the repository secrets `YNAB_CLIENT_ID`, `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID`. The client ID is public; keep the OAuth Client Secret out of this project.

For your own deployment, register its exact HTTPS root redirect URL and privacy policy URL in a separate YNAB OAuth application. Change the Pages project and domain in the workflow and `scripts/ensure-pages.mjs` before enabling deployment. Review `public/_headers` and the privacy policy for your hosting environment.

Before a release, verify production OAuth and reconcile annual totals against an owner-authorized YNAB export locally. Automated checks do not replace live-data verification or YNAB approval. Keep exports, tokens, browser profiles and real financial data out of Git and screenshots.

If something breaks, [open an issue](https://github.com/chekalsky/sankey-yoy-for-ynab/issues) with your browser, the steps and the error message. Use fictional examples or redact financial details; keep tokens and private exports out of issues.

## License and attribution

Source available under the [PolyForm Noncommercial License 1.0.0](LICENSE). For commercial licensing or privacy questions, [contact Ilya Chekalsky](https://chekalsky.com).

We are not affiliated, associated, or in any way officially connected with YNAB or any of its subsidiaries or affiliates. The official YNAB website can be found at [https://www.ynab.com](https://www.ynab.com).

The names YNAB and You Need A Budget, as well as related names, tradenames, marks, trademarks, emblems, and images are registered trademarks of YNAB.
