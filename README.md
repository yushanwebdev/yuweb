# yuweb

A small static-site framework and a personal site built on it, following the
"Web framework decisions" record: pages are plain HTML and CSS, work with
JavaScript disabled, and ship **zero mandatory JavaScript**. Browser code is
opt-in per page.

```
packages/framework   the reusable framework (TypeScript, zero dependencies)
sites/personal       the personal site (placeholder content)
sites/fixture        a second, different site that proves reuse
tests/               browser tests, audits, determinism and removal checks
docs/                spec, decisions, traceability, report, manual checks
```

## Use

Requires Node ≥ 22.18 (runs TypeScript directly; no compile step).

```bash
npm ci
npm run dev -w sites/personal          # http://127.0.0.1:4173, rebuilds on save
npm run build -w sites/personal        # writes sites/personal/dist
SITE_ORIGIN=https://your.domain npm run build -w sites/personal   # adds canonical, feed, sitemap
npm run check                          # everything except Firefox/WebKit and Lighthouse
```

Edit content in `sites/personal/content/` (profile, projects, CV, posts in
Markdown). Replace `you@example.com` before deploying.

## Commit messages

Every commit follows [Conventional Commits 1.0.0](https://www.conventionalcommits.org/en/v1.0.0/),
e.g. `fix(routes): reject routes without a trailing slash`. `npm install`
installs a `commit-msg` hook that checks each message; CI checks every commit
in a pull request and its title. Check your branch before pushing with
`npm run test:commits`. Rules: `docs/decisions/0014-conventional-commits.md`.

## Branch names

Branches are named `<type>/<description>` with the same types, e.g.
`feat/contact-form` or `fix/12-dark-mode-contrast` (`main`, `claude/…` and
GitHub-generated branches are exempt). A `pre-push` hook refuses badly named
branches and CI checks every pull request. Check the current branch with
`npm run test:branch`; rename with `git branch -m <new-name>`. Rules:
`docs/decisions/0015-branch-names.md`.

## Building a site with the framework

```
my-site/
  site.config.ts        export default defineSite({ origin: process.env.SITE_ORIGIN })
  routes/index.ts       export default page({ render: (ctx) => html`<!doctype html>…` })
  routes/posts/[slug].ts  dynamicPage({ entries, render })
  routes/feed.xml.ts    file({ render: (ctx) => … })
  static/               hand-written files, copied byte for byte
  modules/              optional browser modules; a page opts in with modules: ["name"]
```

A folder with only `static/` is already a valid site. See
`docs/framework-spec.md` for the full API and `docs/decisions/` for why things
are the way they are.
