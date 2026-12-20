# Traceability: the decisions record → checks

Each claim in "Web framework decisions" (R p.N = page N of the PDF) mapped to
what verifies it. Kinds:

- **U**: unit/property test, `packages/framework/test/<file>` › test name
- **E**: browser test, `tests/e2e/<spec>` › test name (JavaScript off unless noted)
- **T**: tool, `npm run <script>` (`tests/tools/`)
- **B**: enforced by the build itself (fails the build)
- **M**: manual, by a person (`docs/manual-checks.md`)
- **—**: not applicable yet, with the reason, or **GAP**: applicable but not verified

All automated rows ran green on 2026-12-19 (see `docs/report.md`). Firefox and
WebKit rows run only in CI.

## R p.2 — Decision register

| Claim | Check |
|---|---|
| Fast, hand-authored personal site | E structure › crawl finds the contract routes…; T `lighthouse` (baseline) |
| Own small framework, no existing framework | `sites/fixture` builds with no framework change (T `build:all`; E fixture › generated pages and hand-written /about.html both serve) |
| HTML and CSS work directly; zero mandatory JS | E structure › …required head/landmarks (`no <script>`); T `test:audit`; B script check (decision 0012) |
| Hand-authored HTML/CSS stay valid and first-class | U build › a directory with only static/ builds and copies bytes unchanged; U build › …keeps authored bytes; E fixture › …/about.html |
| Native controls and POST/GET forms without scripts | E contact › form markup per spec; E contact › empty submit and malformed email never reach the server |
| Strict TypeScript for tools and batteries | `tsconfig.base.json`, `tsconfig.browser.base.json`; T `typecheck-all` |
| Functional-first, immutable inputs, private mutation, isolated effects | M code review (spec §0). Not mechanically checkable |
| Static emitter only when repeated content justifies it | Decision 0004 (trigger evaluated) |
| Client state/router/cache/hydration/VDOM deferred; server deferred | Decision 0013; nothing built |

## R p.3 — What ships

| Claim | Check |
|---|---|
| A directory of HTML/CSS/assets is a complete site; no install, build, config needed | U build › a directory with only static/ builds… (zero-config); U build › a directory with no static/, routes/ or config builds an empty output |
| Optional modules only on pages that opt in | E fixture › no other fixture page requests any .js file; U modules › unused modules… are not emitted |
| First acceptance check: open directly and serve as static files | Served: whole e2e suite. Opened directly: E structure › stylesheet linked relatively. **Partial**: directory links under `file://` show a folder listing (decision 0001) |
| Main content, links, CSS, contact work with JS disabled | E structure › every internal link resolves and every #fragment target exists; E structure › default build: mailto… |

## R p.4 — HTML/CSS native baseline, forms

| Claim | Check |
|---|---|
| Stable fragment IDs, semantic headings | E structure › every #fragment target exists; exactly one h1; axe; T `test:html` |
| Browser checks native constraints, no client script | E contact › empty submit and malformed email never reach the server |
| Server validates independently; never trust browser validation | E contact › server-side validation: 422 page is accessible and escaped; E contact › overlong message is rejected server-side even if the browser is bypassed |
| Preserve safe values, associate each error with its field | E contact › server-side validation… (`aria-invalid`, `aria-describedby`, summary links, escaped values) |
| Success → 303; refresh repeats only the GET | E contact › valid submission with hostile + non-ASCII input: exactly one POST… reload does not re-POST |
| Production delivery and abuse protection | **GAP — not possible yet**: no host/provider chosen (decision 0002) |

## R p.5 — CSS and rendering

| Claim | Check |
|---|---|
| Native CSS: Grid/Flex, logical properties, container queries, custom properties, layers, native-state selectors | M review of `sites/personal/static/styles.css` |
| Follow system colour and motion preferences | E a11y › axe (light), axe (dark); reduced motion + forced colours tests |
| Print layout for a résumé | E a11y › print: /cv/ hides nav and footer, shows main |
| System fonts; explicit image dimensions; lazy offscreen; first image eager | All `<img>` have width/height (checked 2026-12-19 by grep, **not yet a test**); M review of markup |
| AVIF/WebP variants optional | — deferred (decision 0009) |
| `content-visibility`, virtualization, workers, WASM only after profiling | — not used |

## R p.6 — Accessibility and compatibility

| Claim | Check |
|---|---|
| Semantic HTML, visible labels, focus styles, status text, accessible server errors | axe on every page (E a11y), T `test:html` (vnu, 0 errors incl. the 422 page) |
| Shared-name `<details>` | E fixture › /faq/: <details name> is exclusive… |
| Filter with radios + `:has()` | E fixture › /filter/: radios filter via :has() with no JS |
| Popover, dialog, view transitions | — not used |
| Keyboard-only use | E a11y › keyboard: Tab reaches every control in DOM order with a visible focus indicator (mutation-tested: removing focus styles fails it) |
| 320 px reflow / zoom | E a11y › no horizontal overflow at 320/768/1024/1360 (320 CSS px = 400 % zoom at 1280) |
| Reduced motion, forced colours | E a11y (emulated) |
| Form submission with scripts disabled | E contact (JS off) |
| Fallback when optional APIs/styles are removed | E fixture › module blocked: no button, mailto link intact |
| Recheck on Firefox, Safari, mobile hardware | Firefox/WebKit engines: CI. Real Safari, phones: **M** |
| Assistive technology | **M** screen-reader checklist |

## R p.7 — Static file generation

| Claim | Check |
|---|---|
| Generators return file records; one emitter | `emit.ts` `FileRecord` exactly as R p.7; U emit |
| Emitter checks traversal, duplicates, collisions with authored files before writing | U emit › aggregates all problems in one error; U emit › property: no problems => normalized and stays inside a directory; U emit › when planEmit fails the old outDir is untouched |
| Escape text and quoted attributes by context; validate URL schemes and attribute names; reject inline event attributes, executable URLs, untrusted raw markup | U html (all context and rejection tests, OWASP-style scheme vectors, entity-encoded schemes) |
| Hand-authored trusted pages pass through unchanged | U build › …keeps authored bytes |
| Deterministic clean build; removing a feature removes only its files | T `test:determinism`; T `test:removal` |
| One route → one output path; reject absolute paths and outside destinations | U routes › mapping, ambiguous route rejected; U emit |
| Build the same inputs twice and compare every byte | T `test:determinism` (two paths, sha256 manifests, no absolute-path leaks) |
| Element-helper rules: keep zero, omit nullish, booleans by presence, keep ARIA strings | U html › escapes strings… keeps 0…; attrs() aria-* false is kept |
| Canonical URLs only when origin is known | E structure › default build: … no canonical; origin build: … canonical everywhere |
| HTML, RSS, sitemap from one path-and-bytes contract | U feeds; E structure › origin build: feed + sitemap are well-formed, absolute |

## R p.8 — TypeScript

| Claim | Check |
|---|---|
| Strict, erasable types, type-only imports | tsconfigs (`strict`, `erasableSyntaxOnly`, `verbatimModuleSyntax`); U modules › non-erasable TypeScript is rejected |
| Browser modules cannot import build code | `tsconfig.browser.base.json` has no Node types; verified 2026-12-19 by adding a module importing `node:fs` (TS2591), **not yet a permanent test** |
| No compiler at runtime; inspect emitted files and dependency tree | Decision 0007; T `test:audit` (per-page totals incl. preloads and deferred modules) |
| Unenhanced pages: no scripts, preloads, hydration data, loaders | B (decision 0012); T `test:audit` |
| Check external data as it enters | U schema; U content › loadJson…; sites validate all content with `schema.ts` |

## R p.9–10 — Functional code, benchmarks

| Claim | Check |
|---|---|
| Pure transforms, early exit, no growing spreads | M code review |
| Benchmarks | — not re-run: no hot path at this site's scale (R p.10: "at 32 inputs all variants took under one microsecond") |

## R p.11 — Browser batteries

| Claim | Check |
|---|---|
| Opt-in per page, preserve original markup | E fixture › no other fixture page requests any .js file; mailto link untouched |
| Blocking the module or API leaves the address usable | E fixture › module blocked: no button, mailto link intact; clipboard fallback path (dynamic import) |
| Last use removed → script, preloads, styles, output disappear | T `test:removal` |
| Mount once, abort on dispose, survive back/forward cache | E fixture › exactly one button, copies, survives back/forward… (JS on) |
| No DOM-wide observers, registry or serialized trees | M review of `sites/fixture/modules/` |
| Dynamic import for deferred work; count trigger and fetched bytes | U modules › dynamic deps are emitted but not preloaded; T `test:audit` (deferred bytes listed separately) |

## R p.12–14 — State, server, failure cases

| Claim | Check |
|---|---|
| State ownership rules | — no app state exists |
| Deploy: cache headers, compression, redirects, form behaviour | **GAP — no host chosen** |
| Failure-case regression tests (React #22361 …) | — apply at stages 4–5 (decision 0013) |

## R p.15 — Performance

| Claim | Check |
|---|---|
| Zero mandatory JS (adopted limit) | as R p.2 |
| LCP ≤ 2.5 s (goal ≤ 1 s), CLS ≤ 0.1 (goal ≤ 0.02) | T `lighthouse`: lab median LCP 753 ms, CLS 0 on 7 page types. Lab only; **field data GAP** (needs real traffic; a RUM script would break zero-JS) |
| INP ≤ 200 ms (goal ≤ 100 ms) | — no interactions beyond native controls; TBT 0 ms |
| HTML ≤ 20 KB, CSS ≤ 10 KB compressed | T `test:audit`: max HTML 914 B br, CSS 1.8 KB br (proposals, not gates) |
| Enhanced page JS ≤ 30 KB, deferred reported separately | T `test:audit`: fixture /contact/ 734 B br + 343 B br deferred |
| Record which batteries contributed each file per route | T `test:audit` (`reports/sizes.md`) |
| Midrange phone, sample counts, medians | Lighthouse: 5 runs, medians, mobile emulation. Real phone: **M** |
| Cold first-click test for deferred work | **GAP** (only the clipboard-fallback path is deferred) |

## R p.16 — Implementation order

| Stage | Status |
|---|---|
| 1 Publish the personal site | Built and verified except real deployment and form delivery (no host) |
| 2 Generate repeated content | Done; deterministic, collision-checked, escaping-tested, hand-written files unchanged |
| 3 One isolated interaction | Done in the fixture only (copy-email); fails safely, cleans up, nothing on other pages, removal verified. Not added to the personal site (no need shown) |
| 4–5 Shared state, app shell | Not started (decision 0013) |
| Decisions recorded | `docs/decisions/` |
