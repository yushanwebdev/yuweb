import type { APIRequestContext, Browser, BrowserContext, BrowserContextOptions, Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { PORTS, url } from "../support/ports.ts";

export type SiteDef = Readonly<{ name: string; port: number; personal: boolean }>;

export const SITES: readonly SiteDef[] = [
  { name: "personal", port: PORTS.personal, personal: true },
  { name: "personal-origin", port: PORTS.origin, personal: true },
  { name: "personal-form", port: PORTS.form, personal: true },
  { name: "fixture", port: PORTS.fixture, personal: false },
];

export type Crawl = Readonly<{
  /** html pages (path -> body), 200 only */
  pages: ReadonlyMap<string, string>;
  /** every same-origin link seen: [fromPath, resolved path+hash] */
  links: readonly (readonly [string, string])[];
}>;

const cache = new Map<number, Promise<Crawl>>();

/** Crawl same-origin <a href> from "/" (plus `extra` seeds). Works on the raw HTML; no browser needed. */
export function crawl(request: APIRequestContext, port: number, extra: readonly string[] = []): Promise<Crawl> {
  const key = port;
  let c = cache.get(key);
  if (!c) {
    c = doCrawl(request, port, extra);
    cache.set(key, c);
  }
  return c;
}

async function doCrawl(request: APIRequestContext, port: number, extra: readonly string[]): Promise<Crawl> {
  const origin = new URL(url(port));
  const pages = new Map<string, string>();
  const links: (readonly [string, string])[] = [];
  const seen = new Set<string>();
  // Seeds: routes the contract requires but that nothing links to (they are asserted to exist separately).
  const queue = ["/", "/404.html", "/contact/sent/", "/about.html", ...extra];
  while (queue.length > 0) {
    const p = queue.shift() as string;
    if (seen.has(p)) continue;
    seen.add(p);
    const res = await request.get(url(port, p), { maxRedirects: 0 });
    const type = res.headers()["content-type"] ?? "";
    if (res.status() !== 200 || !type.includes("text/html")) continue;
    const body = await res.text();
    pages.set(p, body);
    for (const m of body.matchAll(/<a\b[^>]*?\shref=(?:"([^"]*)"|'([^']*)')/gi)) {
      const href = decodeEntities(m[1] ?? m[2] ?? "");
      let u: URL;
      try { u = new URL(href, new URL(p, origin)); } catch { continue; }
      if (u.origin !== origin.origin) continue;
      links.push([p, u.pathname + u.search + u.hash]);
      if (!seen.has(u.pathname)) queue.push(u.pathname);
    }
  }
  return { pages, links };
}

export function decodeEntities(s: string): string {
  return s.replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos);/gi, (_, e: string) => {
    const l = e.toLowerCase();
    if (l === "amp") return "&";
    if (l === "lt") return "<";
    if (l === "gt") return ">";
    if (l === "quot") return '"';
    if (l === "apos") return "'";
    return String.fromCodePoint(l.startsWith("#x") ? parseInt(l.slice(2), 16) : parseInt(l.slice(1), 10));
  });
}

/**
 * Run `fn` in a fresh JS-ENABLED context. The pages ship no scripts (personal: zero, fixture: only
 * /contact/), so layout, focus order and styles are identical with JS on or off; JS is only needed
 * so that page.evaluate / axe-core can run (they cannot run in a JS-disabled context).
 */
export async function withJs<T>(
  browser: Browser,
  opts: BrowserContextOptions,
  fn: (page: Page, context: BrowserContext) => Promise<T>,
): Promise<T> {
  const context = await browser.newContext({ javaScriptEnabled: true, ...opts });
  try {
    const page = await context.newPage();
    return await fn(page, context);
  } finally {
    await context.close();
  }
}

export type FocusReport = Readonly<{ expected: number; visited: readonly number[]; invisible: readonly string[] }>;

/**
 * Press Tab from the top of the page and record which focusable (tagged by DOM order) receives
 * focus each time, plus whether it has a visible focus indicator.
 * `outlineOnly` (forced-colors) ignores box-shadow, which the UA does not render in that mode.
 */
export async function tabThrough(page: Page, outlineOnly = false): Promise<FocusReport> {
  const expected = await page.evaluate(() => {
    const sel = 'a[href], button, input:not([type="hidden"]), select, textarea, summary, [tabindex]:not([tabindex="-1"])';
    let n = 0;
    for (const el of Array.from(document.querySelectorAll<HTMLElement>(sel))) {
      if ((el as HTMLInputElement).disabled) continue;
      const style = getComputedStyle(el);
      if (style.visibility === "hidden" || style.display === "none") continue;
      if (el.getClientRects().length === 0) continue;
      // Native radio-group semantics: Tab visits only the checked radio (or the first if none is
      // checked); the others are reached with arrow keys, so they are not expected in Tab order.
      if (el instanceof HTMLInputElement && el.type === "radio" && el.name) {
        const group = Array.from(document.querySelectorAll<HTMLInputElement>(`input[type="radio"]`)).filter((r) => r.name === el.name && r.form === el.form);
        const stop = group.find((r) => r.checked) ?? group[0];
        if (stop !== el) continue;
      }
      el.setAttribute("data-kbd-idx", String(n++));
    }
    (document.activeElement as HTMLElement | null)?.blur();
    window.scrollTo(0, 0);
    return n;
  });
  const visited: number[] = [];
  const invisible: string[] = [];
  for (let i = 0; i < expected; i++) {
    await page.keyboard.press("Tab");
    const info = await page.evaluate((outlineOnlyArg: boolean) => {
      const el = document.activeElement as HTMLElement | null;
      if (!el || el === document.body) return { idx: -1, label: "body", ok: false };
      const cs = getComputedStyle(el);
      const outline = cs.outlineStyle !== "none" && parseFloat(cs.outlineWidth) > 0;
      const shadow = !outlineOnlyArg && cs.boxShadow !== "none";
      const label = `${el.tagName.toLowerCase()}${el.id ? "#" + el.id : ""} "${(el.textContent ?? "").trim().slice(0, 30)}"`;
      return { idx: Number(el.getAttribute("data-kbd-idx") ?? -1), label, ok: outline || shadow };
    }, outlineOnly);
    visited.push(info.idx);
    if (!info.ok) invisible.push(info.label);
  }
  return { expected, visited, invisible };
}

export function violationsSummary(violations: readonly { id: string; help: string; nodes: readonly { target: unknown; html: string }[] }[]): string {
  return violations
    .map((v) => `${v.id}: ${v.help}\n` + v.nodes.map((n) => `    ${JSON.stringify(n.target)} ${n.html.slice(0, 120)}`).join("\n"))
    .join("\n");
}

export const AXE_TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];

/** Run axe with the WCAG A/AA 2.0–2.2 rule tags. (Cast: @axe-core/playwright bundles its own playwright-core typings.) */
export async function runAxe(page: Page) {
  const builder = new AxeBuilder({ page: page as unknown as ConstructorParameters<typeof AxeBuilder>[0]["page"] });
  return builder.withTags(AXE_TAGS).analyze();
}
