# Decision records

Format from the record (R p.16, "How decisions change"): the problem, the
platform solution tried, the smallest useful addition, its owner, its measured
cost, and the condition for removal. "Owner" is the part of the repo that must
change if the decision is reversed. Costs marked *measured* come from
`reports/` produced by the verification tools (see `docs/report.md`).

| # | Decision | Status |
|---|---|---|
| [0001](0001-relative-links.md) | Generated links and asset URLs are relative | Adopted |
| [0002](0002-contact-mailto-first.md) | Contact ships as a mailto link; the form only when a handler exists | Adopted |
| [0003](0003-origin-only-when-known.md) | Canonical URLs, feed and sitemap only when the origin is known | Adopted |
| [0004](0004-stage-2-generator.md) | Stage 2 (generate repeated content) is triggered | Adopted, re-check with real content |
| [0005](0005-html-template-not-el.md) | A tagged `html` template instead of an `el()` helper | Adopted |
| [0006](0006-route-definitions.md) | `page()` / `dynamicPage()` / `file()` as build-time route definitions; no `enhance()` | Adopted |
| [0007](0007-browser-modules-type-stripping.md) | Browser modules are type-stripped, not bundled | Adopted |
| [0008](0008-markdown-build-dependency.md) | `marked` for writing, build-time only, personal site only | Adopted |
| [0009](0009-svg-placeholders.md) | SVG placeholder images; raster variants deferred | Deferred |
| [0010](0010-typescript-7.md) | TypeScript 7.1.2 instead of the benchmark's 5.9.3 | Adopted |
| [0011](0011-no-live-reload.md) | Dev server does not inject live reload | Adopted |
| [0012](0012-build-rejects-scripts.md) | The build rejects scripts on pages that did not opt in | Adopted |
| [0013](0013-deferred-primitives.md) | Signals, router, hydration, stores, server code: not built | Declined for now |
| [0014](0014-conventional-commits.md) | Every commit follows Conventional Commits 1.0.0 | Adopted |
| [0015](0015-branch-names.md) | Branch names follow `<type>/<description>` | Adopted |
