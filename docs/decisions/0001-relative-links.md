# 0001 — Generated links and asset URLs are relative

Status: Adopted · Record: p.3 (first acceptance check), p.7 (one route, one path)

**Problem.** The record's first acceptance check is "open a hand-authored page
directly and serve it as static files." Root-relative URLs (`/styles.css`,
`/projects/`) resolve to the filesystem root under `file://`, so a page opened
from disk loses its stylesheet; they also break if the site is hosted under a
sub-path.

**Platform solution tried.** Plain relative URLs, computed per page by
`relativeHref(fromRoute, toRoute)`. Every internal link goes through `ctx.href`,
which also feeds the build's broken-link check.

**Remaining limit (accepted).** Directory routes are linked as `../projects/`,
not `../projects/index.html`. On a server that is correct; under `file://` a
browser shows a folder listing instead of the page. Stylesheets, images and the
page itself still work when opened directly. Writing `index.html` into links
would make every public URL uglier to serve the disk-browsing case.

**Smallest addition.** One pure function in `routes.ts`, property-tested.
**Owner.** `packages/framework/src/routes.ts`.
**Cost.** None at runtime; a few bytes per link (`../`).
**Revisit when.** A host requires absolute URLs, or disk browsing of the
whole site becomes a requirement (then add an opt-in `index.html` link mode).
