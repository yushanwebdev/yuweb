# 0003 — Canonical URLs, feed and sitemap only when the origin is known

Status: Adopted · Record: p.7 ("Generate canonical URLs only when the public origin is known")

**Problem.** RSS and sitemaps require absolute URLs; canonical links pointing at
a guessed domain are worse than none.

**Decision.** `site.config.ts` reads `SITE_ORIGIN` at build time. Without it the
build emits no `<link rel="canonical">`, no `feed.xml`, no `sitemap.xml`
(`file()` routes return `null`). With it, all three appear. Both variants are
built and tested (`.out/personal`, `.out/personal-origin`).

**Owner.** `sites/personal/site.config.ts`, `routes/feed.xml.ts`, `routes/sitemap.xml.ts`.
**Cost.** None.
**Condition to change.** Once a domain is chosen, set `SITE_ORIGIN` in the
deploy build.
