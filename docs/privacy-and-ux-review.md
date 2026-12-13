# Privacy and UX decisions

Reviewed 12 December 2026 against CSP for YNAB at commit `c5a503373e24abec9f84515aa5b87d3382f5a0e9`. This review changes Sankey only. The existing Atlas chart and the user’s calendar-year and percentage rules remain the product baseline.

| Area | CSP implementation | Sankey decision |
| --- | --- | --- |
| Access | Browser talks directly to YNAB with read-only OAuth; no transaction-register requests. | Keep direct, read-only category/month endpoints. No full-plan export, account register, transaction history, or backend proxy. |
| Minimum data | Notes support CSP bucket mapping; Assigned and Activity support its two metrics. | Sankey needs activity only. Discard notes, balances, assigned amounts, goals and account details. Cache category metadata once and monthly ID/activity pairs, including zero and refund values. |
| Cache lifetime | Financial summaries and mappings live in localStorage until manually wiped. | Use only sessionStorage, bound to the authorization fingerprint and expiry, at most two hours. Clear previous plan summaries on switching; clear app-owned data on disconnect/expiry. No indefinite device cache. |
| Reload and refresh | Cached plans open locally; missing months are filled; the current month refreshes after a TTL. | Complete same-tab reloads make zero YNAB calls. Refresh checks modification metadata once; unknown/changed revisions reload month details. Calendar rollover updates metadata. No polling. |
| Interrupted loads | Missing months and rate-limit states are visible; cached views remain useful. | Save each completed month, retain 429 cooldowns across reloads, resume missing months with two concurrent requests. Keep the last complete chart during failed refreshes and explicitly label it saved data. Never present an incomplete fresh load as complete or as zero spending. |
| View preferences | Date ranges and mapping preferences persist on the device. | Remember years, categories by stable YNAB ID, group/category level, and display mode only in the authorized tab. Money-hidden mode persists across refreshes and plan switching. Reset keeps the display mode. Search text is not retained. |
| Tracking and assets | Simple Analytics receives page views; the badge is fetched from YNAB. | No analytics, pixels, remote error reporting or third-party assets. Serve the permitted badge, fonts and other assets locally. Restrict scripts/fonts to this origin, connections to this origin and YNAB, and disable workers, frames and media. |
| Privacy notice | Purpose, local cache, deletion and renewed-consent language are public before connection. | Keep public privacy/source/contact links and exact YNAB attribution. Explain static-host metadata separately from financial data, browser session restore, browser-managed protection, local downloads, and visible labels in percentage mode. The connection page explains tab caching and links the privacy policy before authorization. No migration screen is needed before the initial launch. Changes to data types or their use still require renewed consent. |
| OAuth integrity | CSP checks mismatched state when both values exist. | Require a fresh, matching, single-use state, reject missing/invalid/future timestamps, clear the callback fragment immediately and keep the bearer token out of URLs, logs and cache ownership fields. |
| Deletion UX | Log out confirms deletion of persistent overrides and cached data. | One explicit Disconnect and clear data action, since Sankey has no authored mappings to protect. Abort requests/exports, clear memory and app-owned tab storage, and distinguish local deletion from YNAB access revocation. Report blocked deletion honestly. |
| Failure UX | Config errors and loading states have visible screens. | Add a static boot fallback, React recovery screen, actionable blocked-storage and connection messages, plus cached recovery states. These protect Sankey from blank screens; they are not a diagnosis of the reported transient CSP blank page. |
| Downloads | Browser-generated data stays local. | Generate CSV/PNG locally. Percentage mode removes calculated money values and recognizable currency-labelled values from labels, including plan names and accessible text. Cancel a pending amount PNG when the view changes or disconnects. Escape spreadsheet-formula labels in CSV. |

## Evidence and limits

The test suite checks OAuth freshness and single use, storage denial/quota, expiry/deletion, cache authorization binding, data minimization, zero/refund/history preservation, cold/reload/refresh request counts, interrupted loading, plan isolation, calendar boundaries, stable view restoration, label redaction and spreadsheet-safe CSV labels. Browser fixtures use fictional records only and additionally exercise real reloads, canceled PNGs, failed refreshes, accessible/DOM privacy and disconnect cleanup. Generated fixture pages are removed by a clean production build.

Percentage mode keeps plan/category names visible. Currency-free numbers or other personal information in those names may remain. Browser storage is not encrypted by the app. A browser can restore a closed tab’s session; expiry checks prevent that session being reused after authorization expires. Website requests still reach Cloudflare; requests for financial data go directly to YNAB.

A live response-header check on 12 December found Cloudflare `NEL`/`Report-To` headers on the production domain. The privacy page now explicitly distinguishes these provider-added connectivity reports from application telemetry. Cloudflare documents disabling NEL as a zone setting. That is a permanent change affecting `chekalsky.com` and all its subdomains; it has not been applied. Do not claim all browser reporting is disabled until the owner approves that change and live headers are verified afterward. [Cloudflare NEL](https://developers.cloudflare.com/network-error-logging/#privacy).

Release still needs production OAuth verification and YNAB review; automated tests are not YNAB approval or a live-data reconciliation. Commit/deployment requires the owner’s approval.

## Reference implementation and requirements

- [CSP storage and deletion](https://github.com/chekalsky/csp-for-ynab/blob/c5a503373e24abec9f84515aa5b87d3382f5a0e9/src/storage.ts)
- [CSP cached loading and refresh](https://github.com/chekalsky/csp-for-ynab/blob/c5a503373e24abec9f84515aa5b87d3382f5a0e9/src/App.tsx)
- [CSP connection, privacy and attribution](https://github.com/chekalsky/csp-for-ynab/blob/c5a503373e24abec9f84515aa5b87d3382f5a0e9/src/pages.tsx)
- [CSP OAuth](https://github.com/chekalsky/csp-for-ynab/blob/c5a503373e24abec9f84515aa5b87d3382f5a0e9/src/oauth.ts)
- [CSP security headers](https://github.com/chekalsky/csp-for-ynab/blob/c5a503373e24abec9f84515aa5b87d3382f5a0e9/public/_headers)
- [YNAB user data policy](https://api.ynab.com/#oauth-requirements)
