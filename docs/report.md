# Verification report — 2026-12-19

Machine: Linux container, Node 22.23.5, TypeScript 7.1.2, Playwright 1.63.0
(Chromium 1243 only; Firefox and WebKit run in CI), Java 21 (vnu), Lighthouse
via @lhci/cli 0.18.0. All content is placeholder.

## Results

| Check | Command | Result |
|---|---|---|
| Type checks (framework, sites, browser modules, tests) | `node tests/tools/typecheck-all.ts` | **pass**, 0 errors |
| Unit + property tests | `npm run test:unit` | **pass**, 202/202 |
| Build all four outputs | `npm run build:all` | **pass**: personal 22 pages, fixture 15 pages |
| Output audit (no scripts on unenhanced pages, sizes) | `npm run test:audit` | **pass**. Personal: 0 scripts, 0 `.js` files. Fixture: only `/contact/` has a module (734 B br, plus 343 B br deferred) |
| Determinism (two paths, sha256 manifests, no path leaks) | `npm run test:determinism` | **pass**, both sites, default and env-variant builds |
| Removal (drop the last battery opt-in, rebuild) | `npm run test:removal` | **pass**: 21 → 17 files; exactly the 4 module files gone; every other file byte-identical except the contact page, which differs only by the 3 asset tags |
| HTML validation (Nu Html Checker) | `npm run test:html` | **pass**, 82 files, 0 errors (incl. the 422 error page) |
| Browser tests, Chromium, JS off unless noted | `npm run test:e2e:local` | **pass**, 47/47 |
| Browser tests, Chromium + Firefox + WebKit | GitHub Actions | **pass**, 141/141 (second run; the first run's 2 failures are listed below) |
| Lighthouse in CI | GitHub Actions `lighthouse` job | **pass** (report uploaded as an artifact) |
| Lighthouse baseline (mobile, 5 runs, medians) | `npm run lighthouse` | score 100; LCP 753 ms; CLS 0; TBT 0 ms; 3.9–12.4 KB per page (7 page types) |
| Manual: screen readers, real devices | `docs/manual-checks.md` | **not done**, needs a person |

Whole pipeline (`npm run check`): exit 0 in 64 s.

### Sizes (brotli, `.out/personal`)

Largest HTML: `index.html` 914 B. Stylesheet: 1.8 KB. Proposed budgets from
R p.15 (HTML ≤ 20 KB, CSS ≤ 10 KB) are met with large margins. They are **not**
CI gates yet; R p.16 says budgets become release checks after a representative
baseline, which needs real content and images. Full table: `reports/sizes.md`.

## Problems found and fixed during verification

1. **Forgeable "safe markup" marker** (framework, review): the `Html` brand used
   `Symbol.for`, so any code could fake pre-escaped markup. Now a module-private
   symbol. Regression test added.
2. **Entity-encoded `javascript:` in static template URLs** (framework, review):
   `href="&#106;avascript:…"` passed the scheme check because browsers decode
   entities before parsing the URL. Static parts are now decoded for the check;
   interpolated values (which are escaped and never decoded) are checked as
   written. Regression tests added.
3. **Fixture dark-mode contrast** (found by axe): links were `#ffb37a` with no
   explicit page background (ratio 1.75:1). Explicit colours set for both schemes.
4. **Lighthouse measured 5 arbitrary pages** (lhci autodiscovery limit): now 7
   explicit page types.
5. **First CI run, 139/141** (found only off Chromium):
   - Firefox: with scripting off, Playwright cannot read page JS properties;
     the `<details name>` test now checks the reflected `open` attribute.
   - WebKit: the copy-email button used engine-default colours that failed
     contrast in dark mode; it now has explicit colours in both schemes and a
     forced-colours rule.

Mutation check: removing focus styles from the personal stylesheet made the
keyboard test fail on all three personal builds, as it should.

## Ambiguities in the record and how they were resolved

| Record | Resolution |
|---|---|
| "Open a hand-authored page directly" vs pretty URLs and `action="/contact/"` (R p.3–4) | Relative links; pages open from disk with styles. Directory links under `file://` show a folder listing (decision 0001) |
| Contact form needs a handler but server is deferred (R p.4, p.13) | Ship `mailto:`; form behind `CONTACT_ACTION`, fully tested against a local handler (decision 0002) |
| Canonical only when origin known; RSS needs absolute URLs (R p.7) | `SITE_ORIGIN` at build time gates canonical, feed, sitemap (decision 0003) |
| `el()`, `page()`, `enhance()` are candidates only (R p.2, p.7) | `html` template instead of `el()`; `page()` as build-time route definition; no `enhance()` (decisions 0005, 0006) |
| Benchmark used TypeScript 5.9.3 (R p.10) | 7.1.2, type checking only (decision 0010) |
| Stage 3 battery on a personal site with no shown need (R p.16) | Built and verified in the fixture only |

## Not done, and why

- **Deployment, real form delivery, cache/compression headers** (R p.13, p.16
  stage 1): needs your choice of host and mail provider.
- **Field performance data**: needs real traffic. A measuring script would
  break the zero-JavaScript rule; CrUX is the option once traffic qualifies.
- **Screen readers and real phones**: `docs/manual-checks.md`.
- **Two claims verified once, not yet as permanent tests**: every `<img>` has
  width/height; browser modules cannot import `node:fs`.
- **Cold first-click test** for the battery's deferred fallback.
- **Publishing the framework to npm**: Node does not strip types inside
  `node_modules`, so a published package would need a `tsc` emit step. In-repo
  use works as is.
