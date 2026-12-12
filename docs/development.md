# Development and deployment

For installing and connecting a personal local copy, start with the [README](../README.md#set-it-up-on-your-computer).

## Checks

Use Node 22.12 or newer. The repository’s `.nvmrc` selects Node 22.

```sh
npm ci
npm test
npm run build
```

The tests cover calendar boundaries, activity/refunds, request resumption and caching, plan isolation, OAuth state and expiry, consent versions, storage failures, percentage privacy, view restoration and CSV label safety. The build also type-checks the app and creates a real static `/privacy/` route.

## Browser fixtures

Build first, then generate the fictional-data pages and start the preview server:

```sh
npm run build
node scripts/browser-fixture.mjs
npm run preview
```

Open the address printed by Vite, with one of these paths:

| Path | Check |
| --- | --- |
| `/reload-check.html` | Full browser regression, including an actual reload, request counts, failed refresh, plan switching, exports and disconnect |
| `/reload-check.html?initial-failure` | Refresh recovers a failed initial plan-list request |
| `/reload-check.html?storage-failure` | Failed preference writes warn immediately and keep money hidden after reload |
| `/reload-check.html?currency=JPY` | Non-EUR formatting and accessible chart currency |
| `/check.html?preview` | Keep the fictional dashboard visible for layout inspection |
| `/check.html?blocked-storage` | Storage denial recovery without financial requests |
| `/check.html?renew-consent&preview` | Privacy-update gate before any financial requests |
| `/check.html?render-error` | Safe recovery from an unexpected render error |

The fixture intercepts API calls with fictional data and displays a PASS or FAILED banner. Never deploy the generated fixture pages. Run `npm run build` again to remove them from `dist`.

## Deploy your own copy

Create a separate YNAB OAuth application for your deployment. Register its exact HTTPS root redirect URL and public privacy policy URL, and enable default plan selection. Keep the Client Secret out of this project.

The repository’s GitHub Actions workflow deploys to Cloudflare Pages on pushes to `main`. Configure these repository secrets:

- `YNAB_CLIENT_ID`: public OAuth Client ID.
- `CLOUDFLARE_API_TOKEN`: Cloudflare Pages deployment token.
- `CLOUDFLARE_ACCOUNT_ID`: target account.

The existing workflow and `scripts/ensure-pages.mjs` use this project’s Pages name and production domain. Fork owners should change those targets before enabling deployment.

Review `public/_headers` and the privacy policy for your hosting environment. The deployed `config.json` contains only the public Client ID. Static HTML is revalidated; fingerprinted assets are cached separately. Financial data uses the browser’s authorization-bound tab cache rather than HTTP caching.

## Release verification

Verify real OAuth on the production domain and compare annual category totals against an owner-authorized YNAB spending export locally. Keep exports, tokens, browser profiles and real financial data out of Git and screenshots.

New OAuth clients start in Restricted Mode. Submit the working site and privacy policy to YNAB before broad rollout; tests are not YNAB approval or a live-data reconciliation. See [YNAB’s review process](https://api.ynab.com/#oauth-restricted-mode).

Cloudflare NEL is currently enabled for `chekalsky.com`. Disabling it is a separate zone-wide setting affecting every subdomain. Verify live response headers after any approved change and update the policy accordingly.
