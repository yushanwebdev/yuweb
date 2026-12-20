import { test, expect } from "@playwright/test";
import { PORTS, url } from "../support/ports.ts";
import { SITES, crawl, decodeEntities } from "./helpers.ts";

const PERSONAL_ROUTES = ["/", "/projects/", "/writing/", "/cv/", "/contact/", "/contact/sent/", "/404.html"];

function count(re: RegExp, s: string): number {
  return Array.from(s.matchAll(re)).length;
}

for (const site of SITES) {
  test.describe(`${site.name} :${site.port}`, () => {
    test("crawl finds the contract routes and every page has the required head/landmarks", async ({ request }) => {
      const { pages } = await crawl(request, site.port, ["/404.html"]);
      expect(pages.size, "crawl found pages").toBeGreaterThan(3);
      const paths = [...pages.keys()].sort();

      if (site.personal) {
        for (const r of PERSONAL_ROUTES) expect(paths, `route ${r} exists`).toContain(r);
        expect(paths.filter((p) => /^\/projects\/[^/]+\/$/.test(p)).length, "project pages").toBe(10);
        expect(paths.filter((p) => /^\/writing\/[^/]+\/$/.test(p)).length, "writing pages").toBe(5);
      } else {
        for (const r of ["/about.html", "/recipes/", "/faq/", "/filter/", "/contact/", "/404.html"]) {
          expect(paths, `route ${r} exists`).toContain(r);
        }
        expect(paths.filter((p) => /^\/recipes\/[^/]+\/$/.test(p)).length, "recipe pages").toBeGreaterThan(0);
        expect(paths.filter((p) => /^\/guides\/[^/]+\/$/.test(p)).length, "guide pages").toBeGreaterThan(0);
      }

      const titles = new Map<string, string>();
      for (const [p, body] of pages) {
        const where = `${site.name} ${p}`;
        expect.soft(body, `${where}: lang`).toMatch(/<html[^>]*\slang="en"/i);
        expect.soft(count(/<h1[\s>]/gi, body), `${where}: exactly one h1`).toBe(1);
        const t = /<title>([^<]*)<\/title>/i.exec(body);
        const title = t ? decodeEntities(t[1] as string).trim() : "";
        expect.soft(title, `${where}: non-empty title`).not.toBe("");
        if (titles.has(title)) expect.soft(titles.get(title), `${where}: title "${title}" duplicates another page`).toBeUndefined();
        titles.set(title, p);
        expect.soft(body, `${where}: viewport meta`).toMatch(/<meta[^>]+name="viewport"/i);
        if (site.personal || p !== "/about.html") {
          expect.soft(body, `${where}: meta description`).toMatch(/<meta[^>]+name="description"[^>]+content="[^"]+"/i);
        }
        if (site.personal) {
          expect.soft(body, `${where}: charset`).toMatch(/<meta\s+charset="utf-8"/i);
          expect.soft(body, `${where}: color-scheme`).toMatch(/<meta[^>]+name="color-scheme"[^>]+content="light dark"/i);
          expect.soft(body, `${where}: skip link`).toMatch(/<a[^>]+class="skip-link"[^>]+href="#main"|<a[^>]+href="#main"[^>]+class="skip-link"/i);
          expect.soft(body, `${where}: main#main`).toMatch(/<main[^>]+id="main"/i);
          expect.soft(body, `${where}: nav aria-label=Main`).toMatch(/<nav[^>]+aria-label="Main"/i);
          expect.soft(body, `${where}: no <script>`).not.toMatch(/<script/i);
          expect.soft(body, `${where}: stylesheet linked relatively`).toMatch(/<link[^>]+rel="stylesheet"[^>]+href="(?!\/|https?:)[^"]+"|<link[^>]+href="(?!\/|https?:)[^"]+"[^>]+rel="stylesheet"/i);
          if (p !== "/404.html" && p !== "/contact/sent/") {
            expect.soft(body, `${where}: aria-current`).toMatch(/aria-current="page"/);
          }
        } else if (p !== "/contact/") {
          expect.soft(body, `${where}: no <script> (only /contact/ opts into a module)`).not.toMatch(/<script/i);
        }
      }
    });

    test("every internal link resolves and every #fragment target exists", async ({ request }) => {
      const { pages, links } = await crawl(request, site.port, ["/404.html"]);
      const status = new Map<string, number>();
      for (const [from, target] of links) {
        const u = new URL(target, "http://x");
        const key = u.pathname;
        if (!status.has(key)) status.set(key, (await request.get(url(site.port, key), { maxRedirects: 0 })).status());
        expect.soft(status.get(key), `${site.name}: ${from} -> ${target}`).toBe(200);
        if (u.hash.length > 1) {
          const dest = pages.get(key);
          const id = decodeURIComponent(u.hash.slice(1));
          if (dest !== undefined) {
            const re = new RegExp(`\\s(?:id|name)=("${escapeRe(id)}"|'${escapeRe(id)}')`);
            expect.soft(dest, `${site.name}: ${from} -> ${target}: id "${id}" exists on ${key}`).toMatch(re);
          }
        }
      }
    });
  });
}

function escapeRe(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

test.describe("personal builds: contact, feeds, canonical", () => {
  test("default build: mailto, no form, no feed/sitemap, no canonical", async ({ request }) => {
    const { pages } = await crawl(request, PORTS.personal, ["/404.html"]);
    const contact = pages.get("/contact/") ?? "";
    expect(contact).toMatch(/<a[^>]+href="mailto:you@example\.com"/);
    expect(contact).not.toMatch(/<form/i);
    for (const f of ["/feed.xml", "/sitemap.xml"]) {
      expect((await request.get(url(PORTS.personal, f))).status(), f).toBe(404);
    }
    for (const [p, body] of pages) expect.soft(body, `canonical on ${p}`).not.toMatch(/rel="canonical"/i);
  });

  test("origin build: feed + sitemap are well-formed, absolute, canonical everywhere", async ({ request, browser }) => {
    const { pages } = await crawl(request, PORTS.origin, ["/404.html"]);
    const docs: Record<string, string> = {};
    for (const f of ["/feed.xml", "/sitemap.xml"]) {
      const res = await request.get(url(PORTS.origin, f));
      expect(res.status(), f).toBe(200);
      expect(res.headers()["content-type"] ?? "", f).toMatch(/xml/);
      docs[f] = await res.text();
      expect(docs[f], `${f} has absolute https://example.com URLs`).toContain("https://example.com/");
    }
    // Strict well-formedness via the browser's XML parser (JS-enabled context; no new dependency).
    const context = await browser.newContext({ javaScriptEnabled: true });
    const page = await context.newPage();
    await page.goto("about:blank");
    for (const [f, text] of Object.entries(docs)) {
      const errs = await page.evaluate((src: string) => {
        const doc = new DOMParser().parseFromString(src, "application/xml");
        const err = doc.getElementsByTagName("parsererror");
        // qualified-name match excludes <atom:link> (which carries its URL in href)
        const locs = Array.from(doc.querySelectorAll("*")).filter((e) => ["loc", "link", "guid"].includes(e.tagName)).map((e) => e.textContent ?? "");
        return { parseError: err.length > 0 ? (err[0]?.textContent ?? "error") : null, root: doc.documentElement.localName, locs };
      }, text);
      expect(errs.parseError, `${f} parse error`).toBeNull();
      expect(errs.root, `${f} root`).toBe(f === "/feed.xml" ? "rss" : "urlset");
      for (const l of errs.locs) expect.soft(l, `${f} url`).toMatch(/^https:\/\/example\.com(\/|$)/);
      expect(errs.locs.length, `${f} has urls`).toBeGreaterThan(0);
    }
    await context.close();
    for (const [p, body] of pages) {
      const m = /<link[^>]+rel="canonical"[^>]*>/i.exec(body);
      expect.soft(m, `canonical on ${p}`).not.toBeNull();
      if (m) expect.soft(m[0], `canonical href on ${p}`).toContain(`href="https://example.com${p}"`);
    }
  });
});
