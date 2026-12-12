# Sankey YoY for YNAB

Compare category spending across calendar years using read-only YNAB OAuth. All financial processing happens in the browser. Financial summaries live in memory only. Tokens use tab-scoped sessionStorage and expire within two hours.

## Local development

Use Node 22 or newer, run `npm ci`, copy `public/config.example.json` to `public/config.json`, add the public OAuth Client ID, then run `npm run dev`. Register `http://localhost:5173/` and `https://sankey-yoy-for-ynab.chekalsky.com/` as exact OAuth redirect URLs and enable default plan selection. Register `/privacy` as the privacy URL. Keep the client secret out of this project.

`npm test` covers calendar boundaries, monthly amounts, request resumption and OAuth state handling. `npm run build` type-checks and builds the static site.

## Data and display

One plan at a time. Full past January–December years are selected. The current year becomes eligible in December and remains marked partial. Hidden categories with historical activity are included. Internal and credit-card payment bookkeeping is excluded. Refunds reduce net spending. Negative net spending remains in totals and CSV but has no positive ribbon width.

Category percentages are each category’s share of the selected spending for that year. Annual-total percentages use the first displayed complete year as 100%. Percentage downloads contain only percentages, with currency amounts embedded in names redacted. Amounts mode follows the plan currency. All downloads are generated locally.

## Release

Create a Cloudflare Pages project named `sankey-yoy-for-ynab` and attach the custom domain. Configure repository secrets `YNAB_CLIENT_ID`, `CLOUDFLARE_API_TOKEN`, and `CLOUDFLARE_ACCOUNT_ID`. Pushing main runs tests and deploys `dist` through GitHub Actions. Use HTTPS. Static response headers restrict connections to this origin and YNAB, and permit local blob images for PNG generation.

Before broad rollout, verify owner OAuth on the production domain, compare annual category totals with an owner-supplied YNAB spending export locally, and submit the site to YNAB for removal of Restricted Mode. Keep private exports, real data, tokens, and browser profiles out of git. A code test is not a YNAB approval or a live-data reconciliation.

Privacy and required attribution are available at `/privacy`. Contact https://chekalsky.com for privacy requests.

For browser regression checks, build first and run `node scripts/browser-fixture.mjs`. Serve `dist/` locally and open `/check.html`. It intercepts YNAB requests with fictional data, exercises category percentages, indexed totals, PNG/CSV generation, storage and disconnect behavior, and displays a PASS or FAILED banner. Never deploy this fixture; running the build again removes it.
