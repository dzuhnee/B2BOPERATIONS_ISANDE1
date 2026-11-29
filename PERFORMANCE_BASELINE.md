# System Performance Management — Baseline

Sprint 2 deliverable for *"System Performance Management — establish baseline"* (owner: Zel). Covers the three dashboards Zel owns (Engineering Head, Supply Chain Officer, Finance Head) plus the login page every session passes through and the two heaviest dashboards in the app (Business Development, Store Manager), for contrast.

## 1. Method

The app is a static multi-page site (`vercel.json`: `outputDirectory: src`, no build step) backed by Firebase. There is no existing performance tooling in the repo, so this baseline uses headless Chrome driven directly over the DevTools Protocol — no Puppeteer/Playwright install needed, since Node 22+ ships a native `WebSocket` and `fetch`. The script is committed at `scripts/measure-page-weight.mjs` so this baseline is reproducible:

```
python3 -m http.server 8123 --directory src &
"/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" \
  --headless=new --disable-gpu --remote-debugging-port=9222 --user-data-dir=/tmp/chrome-profile &
node scripts/measure-page-weight.mjs
```

Dashboard pages redirect to the login page when there's no authenticated Firebase session (`requireRole()` in `src/js/role-backend.js` calls `alert(...)` then `location.replace("index.html")`). That's also exactly what a real cold, signed-out visit looks like, so the script measures up through that point rather than requiring test credentials — it reads page weight and timing from raw `Network.*`/`Page.lifecycleEvent` CDP events, not `Runtime.evaluate` (which cannot run while that `alert()` dialog is open).

Caveat: localhost load/FCP timings are too fast and noisy to be meaningful in absolute milliseconds (no real network latency, and third-party scripts like `gtag.js` load asynchronously and sometimes land outside the capture window). The reliable, decision-relevant number here is **bytes transferred**, which is deterministic and translates directly into real load time on the connections staff actually use in-store.

## 2. Baseline measurements (before)

| Page | Total transfer | Requests | Heaviest first-party asset |
|---|---:|---:|---|
| `index.html` (login — every session) | 1,493.2 KB | 19 | `jollibee branch red filter.png` — 989.1 KB |
| `engineering-head.html` | 322.2 KB | 16 | *(logo failed to load — see finding 2)* |
| `supply-chain.html` | 626.4 KB | 28 | `b2b logo.png` — 107.4 KB |
| `finance-head.html` | 649.3 KB | 35 | `b2b logo.png` — 107.4 KB |
| `business-development.html` | 751.2 KB | 34 | `b2b logo.png` — 107.4 KB |
| `store-manager.html` | 609.3 KB | 27 | `b2b logo.png` — 107.4 KB |

Two first-party images dominated every page:

- **`images/b2b logo.png`** — 2000×2000px, 107.4 KB, displayed at a maximum of 240×240 CSS px in the sidebar/header. Loaded on **all 12 dashboards and the login page** (13 pages total) — every navigation, every session.
- **`images/jollibee branch red filter.png`** — 989.1 KB, a PNG (not JPEG/WebP) of a photo, fully opaque (no real alpha channel needed). Loaded on the login page, i.e. the very first thing every single session fetches before a user can do anything.

Together these two files accounted for **73%** of the login page's weight and the single largest first-party asset on every dashboard.

## 3. Thresholds

Adapted from Core Web Vitals / RAIL for an internal, authenticated B2B operations tool (not a public marketing site) evaluated over a representative "retail/field Wi-Fi" connection (~200 KB/s, Lighthouse's Slow-4G throughput preset):

| Metric | Target | Needs attention | Fix now |
|---|---|---|---|
| Total page weight per view | < 500 KB | 500 KB – 1 MB | > 1 MB |
| First Contentful Paint | < 1.0 s | 1.0 – 1.8 s | > 1.8 s |
| DOMContentLoaded / interactive | < 2.0 s | 2.0 – 4.0 s | > 4.0 s |
| Instant-feel interaction (toggle, filter, tab switch) | < 100 ms | 100 – 300 ms | > 300 ms |
| "Doing work" interaction (report generation, PDF export) | < 1.0 s to first feedback | 1.0 – 2.5 s | > 2.5 s |

At 200 KB/s, the login page's pre-fix image weight alone (1,096.5 KB) cost roughly **5.5 seconds** of pure transfer time before the page could render — failing both the page-weight and FCP targets above.

## 4. Fix applied (most consequential bottleneck)

The oversized images were the highest-leverage fix: safe, zero logic changes, and on the critical path of every single page view in the app.

- `images/b2b logo.png` → `images/b2b-logo.webp`: resized to 480×480 (2x the largest rendered size) and re-encoded as WebP (alpha preserved — the logo genuinely uses transparency). **107.4 KB → 15.5 KB (-85.6%)**, applied across all 13 pages.
- `images/jollibee branch red filter.png` → `images/login-hero.webp`: same dimensions, flattened the unused alpha channel, re-encoded as WebP — consistent with the convention already used for the other site photos in `business-development-data.js`. **989.1 KB → 52.0 KB (-94.7%)**.
- Net effect: the login page's first-party image payload drops from **1,096.5 KB to 67.5 KB (-93.8%)**; every dashboard's logo drops from **107.4 KB to 15.5 KB (-85.6%)** on every load.
- Verified visually (headless screenshot, see below) — no visible quality loss, no layout shift (both replacements keep the original aspect ratio and the containers size the image via fixed CSS dimensions, not intrinsic pixel size).
- Original oversized files removed from the repo (`git rm`); new assets committed in their place.

**Bug caught in the process:** `engineering-head.html` referenced `images/b2blogo.png` (no separator) — a 404 — so the Engineering Head dashboard's logo was silently broken on every load. Fixed to point at the new `b2b-logo.webp`, same as every other dashboard. Also updated the two other places that load the logo directly in JS for PDF/report generation (`src/js/report-export.js`, `src/js/store-trainer.js`) — both just draw whatever image loads onto a canvas/`<img>`, so the format swap is transparent to them.

**Bonus fix, same risk class:** all 12 dashboards loaded `https://unpkg.com/lucide@latest` unversioned, which costs an extra HTTP redirect (unpkg resolves `@latest` → an exact version → the actual file path) on every single dashboard load. Pinned to the currently-resolved `lucide@1.84.0` and the full file path, removing that redirect entirely.

### Results (after)

| Page | Before | After | Δ |
|---|---:|---:|---:|
| `index.html` | 1,493.2 KB | 303–465 KB* | -69% to -80% |
| `engineering-head.html` | 322.2 KB (logo broken) | 349.4 KB (logo now loads) | bug fixed, +15.5 KB for a working logo vs. the 107 KB it should have cost |
| `supply-chain.html` | 626.4 KB | 534.6 KB | -14.7% |
| `finance-head.html` | 649.3 KB | 557.6 KB | -14.1% |
| `business-development.html` | 751.2 KB | 660.2 KB | -12.1% |
| `store-manager.html` | 609.3 KB | 517.5 KB | -15.1% |

\* Range reflects whether Google Tag Manager's async `gtag.js` (162 KB) happened to load inside the capture window — see the methodology caveat above. The deterministic, directly-attributable number is the first-party image reduction (-93.8%) reported above.

The remaining weight on dashboard pages is now dominated by third-party CDN resources (Firebase SDK ≈ 170 KB, `lucide` ≈ 118 KB, Google Fonts, `dashboard.css` 75.9 KB) rather than a single oversized local image — see the backlog below.

## 5. Key interactions — inventory and status

Interaction timing for authenticated flows (report generation, table filter/search, approval actions) could not be measured in this pass: every one of them sits behind `requireRole()`, which requires a real Firebase session, and no test credentials were available in this environment. What's documented here is the interaction inventory and the thresholds they should be held to (Section 3); actual measurement is logged as the top backlog item below.

Identified key interactions per representative dashboard, from reading the handlers directly:

- **Report generation / PDF export** (`src/js/report-export.js`, shared across Engineering Head, Supply Chain, Finance Head, Store Manager, and others) — builds an HTML report client-side from an in-memory data structure and opens a print window; CPU-bound, not network-bound. At today's seeded demo-data volume (a handful of rows per report) this is almost certainly fast, but it has not been profiled against realistic record counts.
- **Certificate PDF generation** (`src/js/store-trainer.js`, `generateCertificatePDF`) — loads the logo onto a canvas and hands off to `jsPDF`; same CPU-bound profile.
- **Table filter / search** on Supply Chain, Finance Head, Business Development, Store Manager — client-side array filtering over data already in memory; fast at current demo volume, worth re-checking once real Firestore volumes grow (per `ISANDE2_JIRA_PLAN.md`, data beyond the seeded 20 July 2026 / July 2026 records doesn't exist yet to test against).

## 6. Prioritized backlog (logged, not fixed in this pass)

1. **High — Firebase SDK not tree-shaken.** `firebase-app.js` + `firebase-auth.js` + `firebase-firestore.js` + `firebase-analytics.js` (≈179 KB combined) load as separate unbundled ES modules from the gstatic CDN on every dashboard, whether or not that dashboard uses Firestore heavily. A bundled build (even a simple esbuild/Vite pass) could tree-shake unused SDK surface.
2. **Medium — third-party script loading pattern.** Confirm `gtag.js` and the `lucide` `<script>` tag use `async`/`defer` where safe; `lucide` is currently a plain blocking `<script>` in `<head>` on every dashboard (not changed here — removing the redirect was safe, changing load timing wasn't, since some dashboards may call `lucide.createIcons()` assuming synchronous availability).
3. **Low — uncompressed site photo.** `images/pulilan.jpg` (371 KB) on the Business Development proposal map is a real, distinct site photo (verified — not a duplicate of the smaller `pulilan.jpeg`, which is a different site). Worth recompressing to WebP at the same content, consistent with the other 6 site photos already converted in `business-development-data.js`.
4. **Process — interaction-time measurement.** Once a test account with a live Firestore session is available, wrap the handlers in Section 5 with `performance.mark`/`performance.measure` (or record them in DevTools' Performance panel) against realistic record volumes, and re-baseline against the thresholds in Section 3.

## 7. Reproducing this baseline

```
node scripts/measure-page-weight.mjs
```
Requires a local static server on port 8123 (`python3 -m http.server 8123 --directory src`) and headless Chrome with `--remote-debugging-port=9222` (see Section 1). No other dependencies.
