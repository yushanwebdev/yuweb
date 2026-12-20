# 0006 — `page()` / `dynamicPage()` / `file()` as build-time route definitions; no `enhance()`

Status: Adopted · Record: p.2, p.7 ("page() and enhance() are candidate APIs, not commitments")

**Context.** The owner asked for a reusable framework to build sites on. The
record lists `page()` as a candidate API whose adoption trigger is "repeated
work across real pages."

**Decision.** Routes are files in `routes/`; each default-exports a definition
made by `page`, `dynamicPage` or `file`. These run only at build time and
produce ordinary documents. `enhance()` (a browser-side helper) is **not**
built: the only battery so far is self-contained, so there is no repeated
mount/unmount work to justify it (R p.11).

**Acceptance (R p.7).** Generated output must open directly, preserve links and
forms, and contain all important content in the response — checked by the e2e
suite with JavaScript disabled.

**Owner.** `packages/framework/src/site.ts`, `build.ts`.
**Reuse proof.** `sites/fixture` (different structure, no origin, hand-written
page, a battery) builds without framework changes.
