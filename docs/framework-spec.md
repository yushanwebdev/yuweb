# yuweb framework — specification (v0.1)

This is the contract every part of the repo is built against. It implements the
"Web framework decisions" record (the PDF, referred to as **the record**, cited
by page as `R p.N`). When this spec and the record disagree, the record wins and
the disagreement must be raised, not silently resolved.

## 0. Ground rules (apply to all code)

- Node ≥ 22.18. All tooling is TypeScript run **directly by Node type stripping**:
  no compile step for tools (`node packages/framework/src/cli.ts build ...`).
- Erasable syntax only: no `enum`, no `namespace` with values, no parameter
  properties, no decorators. `import type` for types. Relative imports in Node
  code use the `.ts` extension (`import { x } from "./html.ts"`).
- Browser modules (site `modules/` dirs) import siblings with **`.js`** specifiers
  (`import { x } from "./lib/status.js"`) and are type-checked with
  `tsconfig.browser.base.json` (DOM lib, no Node types).
- Functional-first (R p.9): pure functions, readonly inputs, mutation only of
  fresh local values that are returned. No classes unless a native API needs one.
  No global registries, no import-time side effects (R p.8, p.11).
- Effects are isolated: file writes only in `emit.ts`, file reads only in
  `content.ts`, `build.ts`, `modules.ts`; HTTP only in `serve.ts` / `dev.ts`.
- **Determinism**: output must not depend on time, `readdir` order (always sort
  by code unit), absolute paths, PID, or locale. No absolute path ever appears
  in output.
- Errors: throw `Error` subclasses-free plain `Error`s with actionable messages
  that name the file/route. Validation that can find several problems collects
  **all** of them before throwing (one error, message lists each problem).
- Zero runtime dependencies in `packages/framework`.

## 1. Package layout

```
packages/framework/
  package.json        exports: "." -> src/index.ts, "./build" -> src/build.ts,
                      "./emit" -> src/emit.ts, "./serve" -> src/serve.ts,
                      "./modules" -> src/modules.ts; bin yuweb -> src/cli.ts
  src/html.ts         tagged-template HTML with context-aware escaping
  src/xml.ts          escapeXml
  src/routes.ts       route <-> output path, relative hrefs
  src/emit.ts         FileRecord, path validation, collision checks, atomic write, manifest
  src/schema.ts       tiny validators for external data
  src/content.ts      file listing/reading, front matter, JSON loading
  src/feeds.ts        rss(), sitemap()
  src/modules.ts      opt-in browser modules: strip types, dependency graph
  src/site.ts         defineSite, page, dynamicPage, file (authoring API + types)
  src/build.ts        the build pipeline
  src/serve.ts        static request handler + server
  src/dev.ts          watch + rebuild + serve
  src/cli.ts          `yuweb build|serve|dev`
  src/index.ts        re-exports the authoring API only (no build/serve)
  test/*.test.ts      node:test + fast-check
  test/fixtures/      tiny sites used by build tests
```

## 2. `html.ts`

```ts
export type Html = { readonly [K in typeof brand]: string }; // opaque; only this module creates it
export type Attrs = ...;                                     // opaque; only attrs() creates it
export type AttrValue = string | number | boolean | null | undefined;

export function html(strings: TemplateStringsArray, ...values: readonly unknown[]): Html;
export function trusted(markup: string): Html;        // owner-authored markup (e.g. Markdown output). Never request data.
export function attrs(record: Readonly<Record<string, AttrValue>>): Attrs;
export function renderToString(value: Html): string;
export function isHtml(value: unknown): value is Html;
export function escapeText(s: string): string;        // & < > " '  -> &amp; &lt; &gt; &quot; &#39;
export function escapeAttr(s: string): string;        // same set
export function safeUrl(url: string): string;         // returns url unchanged or throws
```

The template's **static parts are parsed once per call site** (cache keyed by the
`TemplateStringsArray` in a `WeakMap`) into a list of interpolation contexts.
Static parts are trusted developer code but are still checked for the forbidden
patterns below. Contexts:

| Context | Allowed values | Output |
|---|---|---|
| Text (between tags) | `string`, finite `number`, `bigint`, `Html`, iterable (array) of these; `null`/`undefined`/`false` | escaped text; Html inserted as is; iterables concatenated; `null`/`undefined`/`false` → `""`; **`0` → `"0"`** |
| Quoted attribute value (`a="…${x}…"` or `'…'`) | `string`, finite `number` | `escapeAttr`. If the attribute is URL-bearing and the interpolation is the **first thing** in the value, the value must pass `safeUrl` |
| Inside a start tag between attributes (`<input ${attrs(...)}>`) | `Attrs`, `null`, `undefined` | the serialized attributes (leading space) |

Everything else **throws a `TypeError`** naming the offending context: `true`,
non-finite numbers, plain objects, functions, symbols, `Html` inside an
attribute, an unquoted attribute value (`a=${x}`), an interpolation inside an
attribute or tag name (`<${t}>`, `data-${k}="1"`), and any interpolation inside
`<script>`, `<style>`, or an HTML comment. `<title>` and `<textarea>` content is
escaped like text.

Forbidden in static parts and in `attrs()` (throw): any attribute whose name
starts with `on` (case-insensitive; inline event handlers, R p.7); an
interpolation into `style` or `srcdoc`; a static URL-bearing attribute value
that fails `safeUrl`.

URL-bearing attributes: `href`, `src`, `action`, `formaction`, `cite`, `poster`,
`data`, `background`, `ping`, `xlink:href`, `manifest`. `srcset`: each candidate
URL must pass `safeUrl`.

`safeUrl(url)`: remove ASCII whitespace and control characters (U+0000–U+0020,
U+007F) **for scheme detection only**; if what remains matches
`^[a-zA-Z][a-zA-Z0-9+.-]*:` the scheme must be one of `http`, `https`,
`mailto`, `tel` (case-insensitive) or it throws. No scheme (relative, `/…`,
`#…`, `?…`, `//host`) is allowed. Returns the original string.

`attrs(record)`: names must match `^[a-zA-Z_:][-a-zA-Z0-9_:.]*$` and not start
with `on` and not be `srcdoc`. Values: `true` → bare name; `false`/`null`/
`undefined` → omitted; **except names starting with `aria-`**, where `true` →
`="true"`, `false` → `="false"` (R p.7: retain ARIA strings), `null`/`undefined`
→ omitted; numbers → `String(n)` (`0` kept); strings → `escapeAttr`, and URL
attributes must pass `safeUrl`. Insertion order is preserved.

## 3. `xml.ts`

`escapeXml(s: string): string` — escapes `& < > " '`; throws on characters not
allowed in XML 1.0 (C0 controls other than tab/LF/CR, U+FFFE, U+FFFF, lone
surrogates).

## 4. `routes.ts`

A **route** is a URL path: starts with `/`; segments match `[A-Za-z0-9._~-]+`;
no empty segments except a trailing `/`; no `.`/`..` segments; no query or
fragment.

```ts
export function validateRoute(route: string): void;            // throws
export function routeToOutputPath(route: string): string;
//   "/" -> "index.html"; "/projects/" -> "projects/index.html";
//   "/feed.xml" -> "feed.xml"; "/404.html" -> "404.html";
//   "/about" (no trailing slash, no extension in last segment) -> throws
//   ("ambiguous route: use /about/ or /about.html"). R p.7: one route, one path.
export function outputPathToRoute(path: string): string;       // inverse; "a/index.html" -> "/a/"
export function relativeHref(fromRoute: string, to: string): string;
```

`relativeHref(from, to)`: `to` is a route optionally followed by `?query` and/or
`#fragment`, or a bare `#fragment`. Returns the shortest relative URL that,
resolved against `https://h` + `from`, equals `https://h` + `to`. Directory of a
route ending in `/` is the route itself; otherwise its parent. Same route with a
fragment → `#frag`; same route without → `./` for directory routes or the file
name otherwise. Examples: (`/projects/`, `/`) → `../`; (`/`, `/projects/`) →
`projects/`; (`/writing/a/`, `/writing/b/#x`) → `../b/#x`; (`/projects/`,
`/styles.css`) → `../styles.css`. **Property:** `new URL(relativeHref(a,b),
"https://h"+a).href === new URL(b, "https://h/").href` for all valid a, b.

Why relative: output works at any base path and when a file is opened directly
from disk (stylesheets resolve). See `docs/decisions/0001-relative-links.md`.

## 5. `emit.ts` (R p.7)

```ts
export type FileRecord = Readonly<{ path: string; contents: string | Uint8Array }>;
export type ManifestEntry = Readonly<{ path: string; bytes: number; sha256: string }>;

export function validateOutputPath(path: string): readonly string[]; // list of problems, [] if ok
export function planEmit(input: Readonly<{ generated: readonly FileRecord[]; authored: readonly FileRecord[] }>): readonly FileRecord[];
export function manifestOf(files: readonly FileRecord[]): readonly ManifestEntry[];
export async function writeOutput(outDir: string, files: readonly FileRecord[], guard: Readonly<{ mustNotContain: readonly string[]; mustNotBeInside: readonly string[] }>): Promise<readonly ManifestEntry[]>;
```

`validateOutputPath` problems: empty; absolute (`/…`, `\…`, drive letter
`C:`); backslash anywhere; NUL or C0/DEL control char; empty segment; `.` or
`..` segment; trailing `/`; longer than 1024 chars; a segment longer than 255
bytes. Valid paths satisfy `path.posix.normalize(p) === p`.

`planEmit` collects **all** problems, then throws one error listing them, before
anything is written: invalid paths (with origin generated/authored); duplicate
paths within generated; generated colliding with authored (R p.7: "collisions
with authored files"); two paths equal case-insensitively (would collide on
macOS/Windows); a path that is also used as a directory (`a` and `a/b.html`).
Returns generated + authored sorted by path (code-unit order). Strings are
encoded as UTF-8; authored files keep their exact bytes.

`writeOutput`: refuses (throws) if `outDir` (resolved) is `/`, the home dir,
equal to or an ancestor of any `mustNotContain` path, or equal to or inside any
`mustNotBeInside` path. The build passes `mustNotContain: [siteDir, routesDir,
staticDir, modulesDir, configFile]` and `mustNotBeInside: [routesDir,
staticDir, modulesDir]`, so `<site>/dist` is fine but `<site>` or
`<site>/static/x` is not. Writes every file into a
fresh sibling temp dir, then replaces `outDir` (remove old, rename temp) so a
failed build never leaves a half-written output. Returns `manifestOf(files)`
(sorted, sha256 hex of the exact bytes).

## 6. `schema.ts` — validate external data as it enters (R p.8)

```ts
export type Validator<T> = (value: unknown, path?: string) => T; // throws Error "path: message"
export type Infer<V> = V extends Validator<infer T> ? T : never;
export function string(o?: { minLength?: number; maxLength?: number; pattern?: RegExp }): Validator<string>;
export function number(o?: { integer?: boolean; min?: number; max?: number }): Validator<number>;
export function boolean(): Validator<boolean>;
export function isoDate(): Validator<string>;   // YYYY-MM-DD and a real calendar date
export function url(o?: { allowRelative?: boolean }): Validator<string>; // absolute http(s), or relative if allowed; also passes safeUrl
export function slug(): Validator<string>;      // ^[a-z0-9]+(?:-[a-z0-9]+)*$
export function literal<const T extends readonly (string | number | boolean)[]>(...values: T): Validator<T[number]>;
export function optional<T>(v: Validator<T>): Validator<T | undefined>;
export function array<T>(v: Validator<T>, o?: { minLength?: number; maxLength?: number }): Validator<readonly T[]>;
export function object<S extends Record<string, Validator<unknown>>>(shape: S): Validator<Readonly<{ [K in keyof S]: Infer<S[K]> }>>;
```

`object` rejects unknown keys and non-plain objects; error paths look like
`projects[3].url`. Returned objects/arrays are fresh and `Object.freeze`d.
Optional keys whose value is `undefined` are omitted from the result.

## 7. `content.ts`

```ts
export async function listFiles(dir: string, o?: { extension?: string; recursive?: boolean }): Promise<readonly string[]>; // POSIX paths relative to dir, sorted; skips names starting with "."
export async function readText(file: string): Promise<string>;                 // UTF-8, strips a leading BOM, normalizes CRLF to LF
export function parseFrontMatter(text: string, source?: string): Readonly<{ data: Readonly<Record<string, string>>; body: string }>;
export async function loadJson<T>(file: string, validate: Validator<T>): Promise<T>; // errors prefixed with the file path
```

Front matter: the text starts with a line `---`, then `key: value` lines (key
`^[a-zA-Z][a-zA-Z0-9_-]*$`, value trimmed, one pair of surrounding double quotes
removed), then a line `---`. Duplicate keys, malformed lines, or a missing
closing `---` throw (naming `source`). No front matter → `data` is `{}`.

## 8. `feeds.ts`

```ts
export function rss(o: Readonly<{ title: string; description: string; origin: string; feedRoute: string; homeRoute: string; lang: string;
  items: readonly Readonly<{ title: string; route: string; date: string /* YYYY-MM-DD */; summary: string }>[] }>): string;
export function sitemap(o: Readonly<{ origin: string; routes: readonly string[] }>): string;
```

RSS 2.0 with `atom:link rel="self"`; items sorted by date desc then route;
`pubDate` in RFC 822 at `00:00:00 GMT`; `lastBuildDate` = newest item date (never
the current time). Sitemap: routes sorted, `<loc>` only (no `lastmod`). Both use
`escapeXml`, absolute URLs = origin + route, and validate origin (see §10).

## 9. `modules.ts` — opt-in browser batteries (R p.11)

A site's `modules/` directory holds browser **entry** modules `<name>.ts`, an
optional `<name>.css` next to each entry, and shared helpers (any `.ts` in the
directory tree). Pages opt in by name: `modules: ["copy-email"]`.

```ts
export type ModuleGraph = Readonly<{
  files: readonly FileRecord[];   // only what opted-in entries reach; paths under "assets/modules/"
  pages: ReadonlyMap<string, Readonly<{ script: string; preloads: readonly string[]; styles: readonly string[] }>>; // keyed by entry name; values are site-root routes like "/assets/modules/copy-email.js"
}>;
export async function compileModules(modulesDir: string, entries: readonly string[]): Promise<ModuleGraph>;
```

- Each reached `x.ts` is type-stripped with `node:module`'s
  `stripTypeScriptTypes(source, { mode: "strip" })` and emitted as
  `assets/modules/<relative path>.js`; `<entry>.css` is emitted as
  `assets/modules/<entry>.css` byte for byte.
- Dependencies are found by scanning the stripped source for static
  `import … from "…"`, `import "…"`, `export … from "…"`, and dynamic
  `import("…")` with a string literal. Specifiers must be relative and end in
  `.js`, and must map to an existing `.ts` inside `modulesDir`; anything else
  (bare specifiers, `.ts`, escaping the dir, non-literal dynamic import) throws.
- `preloads` = transitive **static** dependencies of the entry (sorted, entry
  excluded). Dynamic-import targets (and their deps) are emitted but never
  preloaded (R p.8: deferred bytes measured separately).
- Unknown entry names throw. Modules not reached by any opted-in entry are
  **not emitted** (R p.11: removal leaves no trace).
- Suppress only Node's `stripTypeScriptTypes` ExperimentalWarning.

## 10. `site.ts` — authoring API

```ts
export type SiteConfig = Readonly<{
  origin?: string | undefined;   // "https://example.com" — scheme+host[+port], no path/query/fragment/trailing slash. Absent => no canonical URLs.
  lang?: string;                 // default "en"
  staticDir?: string;            // default "static" — hand-authored files copied byte for byte (may include .html pages)
  routesDir?: string;            // default "routes"
  modulesDir?: string;           // default "modules"
  outDir?: string;               // default "dist"
}>;
export function defineSite(config: SiteConfig): SiteConfig;   // validates, returns frozen copy

export type SiteInfo = Readonly<{ origin: string | undefined; lang: string; siteDir: string }>;
export type BuildContext = Readonly<{ site: SiteInfo }>;
export type PageContext = Readonly<{
  route: string;
  site: SiteInfo;
  href: (to: string) => string;        // relativeHref(route, to); the target is recorded and checked after rendering
  canonical: string | undefined;       // origin + route, only when origin is known (R p.7)
  assets: Html;                        // <link rel="stylesheet">, <link rel="modulepreload">, <script type="module"> for this page's modules; empty Html when none
  routes: readonly string[];           // every HTML route in the build (generated + authored .html), sorted
}>;
export type FileContext = Omit<PageContext, "assets" | "canonical">;

export type RouteDef = /* opaque tagged union */;
export function page(def: Readonly<{ modules?: readonly string[]; render: (ctx: PageContext) => Html | Promise<Html> }>): RouteDef;
export function dynamicPage<E>(def: Readonly<{
  entries: (ctx: BuildContext) => readonly Readonly<{ params: Readonly<Record<string, string>>; data: E }>[] | Promise<readonly Readonly<{ params: Readonly<Record<string, string>>; data: E }>[]>;
  modules?: readonly string[];
  render: (ctx: PageContext, data: E) => Html | Promise<Html>;
}>): RouteDef;
export function file(def: Readonly<{ render: (ctx: FileContext) => string | Uint8Array | null | Promise<string | Uint8Array | null> }>): RouteDef; // null => not emitted
```

`site.config.ts` default-exports `defineSite(...)`. It is optional: a directory
with only `static/` (or no config at all) is a valid site (R p.3: no folder
convention imposed on a hand-written site).

### Route files

Files under `routesDir` ending in `.ts` (excluding names starting with `_` and
`.d.ts`) default-export a `RouteDef`. File path → route:

| File | Route |
|---|---|
| `index.ts` | `/` |
| `about.ts` | `/about/` |
| `projects/index.ts` | `/projects/` |
| `projects/[slug].ts` | `/projects/<slug>/` (dynamicPage; params must be exactly the bracket names; values must be valid route segments) |
| `feed.xml.ts` | `/feed.xml` (a name with an extension keeps it) |
| `404.html.ts` | `/404.html` |

A `[param]` must be a whole segment. `page`/`dynamicPage` must render to a
document; `file` is for anything else. Using `page` in `feed.xml.ts` or `file`
in `about.ts` is allowed only if the output extension matches: HTML defs need a
`.html` output path.

## 11. `build.ts`

```ts
export type BuildResult = Readonly<{
  manifest: readonly ManifestEntry[];
  pages: readonly Readonly<{ route: string; path: string; modules: readonly string[] }>[];
}>;
export async function build(o: Readonly<{ siteDir: string; outDir?: string; manifestPath?: string }>): Promise<BuildResult>;
```

Pipeline (each step collects all of its errors):

1. Load `site.config.ts` via `import(pathToFileURL(...))` if present; else defaults.
2. Read `staticDir` recursively (sorted, dotfiles skipped) as bytes → authored records.
3. Discover route files; import each; validate its default export.
4. Resolve dynamic entries → full route list; detect two definitions of one route.
5. `compileModules` for the union of opted-in names.
6. Render pages, then `file` routes. Rendering is sequential and deterministic.
7. **Link check**: every target passed to `ctx.href` (minus query/fragment) must
   be a generated route, an authored file's route, or a static file path.
8. **Script check** (R p.8, p.11, p.15): a generated page with no modules must
   not contain `<script`, `modulepreload`, `type="importmap"`, or
   `application/json` data blocks; a page with modules must contain its
   `assets` script tag. Authored files are passed through unchecked and
   unchanged (R p.7).
9. `planEmit` → `writeOutput` (site dir protected; `outDir` default
   `<siteDir>/dist`) → manifest. If `manifestPath` is given it must be outside
   `outDir`; write it as pretty JSON with a trailing newline.

## 12. `serve.ts` / `dev.ts` / `cli.ts`

`createStaticHandler(rootDir)` returns `(req, res) => Promise<boolean>`
(`false` = not handled, so callers can add routes, e.g. a test form handler).
GET/HEAD only; decodes and resolves the path and refuses anything outside
`rootDir`; `/x/` → `x/index.html`; `/x` when `x/` is a directory → `301` to
`/x/`; `404.html` (status 404) when missing; correct `content-type` for html,
css, js, mjs, json, xml, svg, png, jpg, jpeg, webp, avif, gif, ico, txt, woff2,
pdf; `cache-control: no-cache`. `serve({ rootDir, port, host = "127.0.0.1" })`.

`yuweb dev [siteDir] [--port 4173]`: build in a **child process**, serve the
output, watch the site dir recursively (ignoring the out dir, dot dirs and
`node_modules`), debounce 100 ms, rebuild in a child process, keep serving the
last good output on failure. **No live-reload script is injected** (it would
violate zero mandatory JavaScript).

CLI: `yuweb build [siteDir=.] [--out <dir>] [--manifest <file>]`,
`yuweb serve [dir=dist] [--port 4173]`, `yuweb dev [siteDir=.] [--port 4173]`.
Exit 0 success, 1 build/validation error (print the aggregated message, no stack
unless `--debug`), 2 usage error. File starts with `#!/usr/bin/env node`.

## 13. Site contracts (used by sites and e2e tests)

### Personal site (`sites/personal`) — zero browser modules

| Route | Must contain |
|---|---|
| `/` | `h1` with the person's name; featured projects (3) linking to `/projects/<slug>/`; recent writing (3); link to `/contact/` |
| `/projects/` | every project as `<article id="project-<slug>">` with `h2`; link to its page |
| `/projects/<slug>/` | 10 projects |
| `/writing/` | every post, newest first, `<time datetime>` |
| `/writing/<slug>/` | 5 posts from Markdown |
| `/cv/` | résumé; print stylesheet hides nav/footer |
| `/contact/` | visible `<a href="mailto:you@example.com">`; the form **only** when the build env has `CONTACT_ACTION` |
| `/contact/sent/` | confirmation |
| `/404.html` | not-found page |
| `/feed.xml`, `/sitemap.xml` | **only** when `SITE_ORIGIN` is set at build time |

Every page: `<html lang="en">`, `<meta charset="utf-8">`, viewport meta,
`<meta name="color-scheme" content="light dark">`, unique `<title>`, meta
description, skip link `<a class="skip-link" href="#main">` as first focusable
element, `<main id="main">`, header `<nav aria-label="Main">` with
`aria-current="page"` on the current section, stylesheet linked relatively.

Contact form (when enabled): `<form method="post" action="${CONTACT_ACTION}">`,
fields `name` (optional, `autocomplete="name"`), `email` (required,
`type="email"`, `autocomplete="email"`), `message` (required,
`maxlength="2000"`), ids equal to names, visible `<label for>`. `lib/contact.ts`
exports pure functions used by the route **and** by the test server:
`validateContact(fields: Readonly<Record<string, string>>) => { values, errors }`
(server-side rules: email required + shape `^[^\s@]+@[^\s@]+\.[^\s@]+$`,
message required and ≤ 2000 chars, name ≤ 200 chars; never trusts the browser)
and `contactPage(ctx: PageContext, state: { action: string | undefined; values;
errors }) => Html` (the full document). The test server builds a `PageContext`
itself (`href` via `relativeHref("/contact/", to)`, `assets: html\`\``,
`canonical: undefined`, `routes: []`). On errors: each invalid field gets
`aria-invalid="true"` and `aria-describedby="<id>-error"`; an error summary
(`<h2>There is a problem</h2>` with links `#<id>`) is the first thing in
`<main>`; submitted values are preserved (escaped). Success = `303` to
`/contact/sent/` (R p.4).

### Fixture site (`sites/fixture`) — proves reuse; deliberately different

No `origin`. Hand-written `static/about.html` (authored, own CSS link) next to
generated routes. `data/recipes.json` → `/recipes/` and `/recipes/<slug>/`;
`/guides/<topic>/` from another dynamic route; `/faq/` using
`<details name="faq">`; `/filter/` filtering a list with radios + CSS `:has()`
(all items visible when `:has()` is unsupported, R p.6); `/contact/` opts into
the `copy-email` battery; `/404.html`.

`copy-email` battery (`modules/copy-email.ts` + `copy-email.css`, helper
`modules/lib/status.ts` imported statically, `modules/lib/select-fallback.ts`
imported dynamically only when the Clipboard API is missing or rejects):
enhances an existing `<a data-copy-email href="mailto:…">`, inserting one
`<button type="button">Copy address</button>` and a `role="status"` live region.
Mount once per element (`data-enhanced` guard), `AbortController` for listeners,
no document-wide teardown, survives back/forward cache restore (no `unload`
handler). If the module or clipboard is blocked the mailto link still works.
The route file must contain exactly one line `    modules: ["copy-email"],`
(the removal test deletes it).

## 14. Build outputs used by verification

| Out dir | Command (from repo root) | Used for |
|---|---|---|
| `.out/personal` | `node packages/framework/src/cli.ts build sites/personal --out .out/personal --manifest .out/personal.manifest.json` | audit, html validation, e2e, Lighthouse |
| `.out/personal-origin` | same with `SITE_ORIGIN=https://example.com` | feed/sitemap/canonical checks |
| `.out/personal-form` | same with `CONTACT_ACTION=/contact/` | contact form e2e |
| `.out/fixture` | `... build sites/fixture --out .out/fixture --manifest .out/fixture.manifest.json` | reuse proof, battery e2e, removal |

Root script `build:all` produces all four. Test server ports: 4301 personal,
4302 personal-form (+ `POST /contact/`), 4303 fixture, 4304 personal-origin.
