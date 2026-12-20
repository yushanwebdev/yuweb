// These checks use page.evaluate / axe-core. (Probed: in Chromium page.evaluate does work with JS disabled, but axe injects scripts into the page and Firefox/WebKit behaviour is not guaranteed, so these
// tests use withJs(): a fresh JS-enabled context.) The pages ship no scripts (the only
// fixture script is on /contact/), so layout, tab order, styles and axe results are identical to the
// JS-off default used by the other specs.
import { test, expect } from "@playwright/test";
import { SITES, crawl, runAxe, tabThrough, violationsSummary, withJs } from "./helpers.ts";
import { PORTS, url } from "../support/ports.ts";

const WIDTHS = [320, 768, 1024, 1360] as const;

async function pagesOf(request: Parameters<typeof crawl>[0], port: number): Promise<string[]> {
  const { pages } = await crawl(request, port, ["/404.html"]);
  return [...pages.keys()].sort();
}

for (const site of SITES) {
  test.describe(`${site.name}`, () => {
    test("no horizontal overflow at 320/768/1024/1360", async ({ browser, request }) => {
      const paths = await pagesOf(request, site.port);
      await withJs(browser, { viewport: { width: 1360, height: 900 } }, async (page) => {
        for (const w of WIDTHS) {
          await page.setViewportSize({ width: w, height: 900 });
          for (const p of paths) {
            await page.goto(url(site.port, p));
            const m = await page.evaluate(() => ({
              sw: document.documentElement.scrollWidth,
              cw: document.documentElement.clientWidth,
            }));
            expect.soft(m.sw, `${site.name} ${p} @${w}: scrollWidth ${m.sw} <= clientWidth ${m.cw}`).toBeLessThanOrEqual(m.cw);
          }
        }
      });
    });

    test("keyboard: Tab reaches every control in DOM order with a visible focus indicator", async ({ browser, request }) => {
      const paths = await pagesOf(request, site.port);
      await withJs(browser, {}, async (page) => {
        for (const p of paths) {
          await page.goto(url(site.port, p));
          const r = await tabThrough(page);
          expect.soft(r.expected, `${p}: has focusables`).toBeGreaterThan(0);
          expect.soft(r.visited, `${p}: tab order`).toEqual(Array.from({ length: r.expected }, (_, i) => i));
          expect.soft(r.invisible, `${p}: focus indicator missing on`).toEqual([]);
          if (site.personal) {
            const first = await page.evaluate(() => {
              const el = document.querySelector('[data-kbd-idx="0"]');
              return { cls: el?.getAttribute("class"), href: el?.getAttribute("href") };
            });
            expect.soft(first, `${p}: skip link is first focusable and targets #main`).toEqual({ cls: "skip-link", href: "#main" });
            expect.soft(await page.locator("#main").count(), `${p}: #main exists`).toBe(1);
          }
        }
      });
    });

    for (const mode of ["reducedMotion", "forcedColors"] as const) {
      test(`${mode}: renders, focus still visible, axe passes`, async ({ browser, request }) => {
        const paths = await pagesOf(request, site.port);
        const media = mode === "reducedMotion" ? { reducedMotion: "reduce" as const } : { forcedColors: "active" as const };
        await withJs(browser, media, async (page) => {
          for (const p of paths) {
            const res = await page.goto(url(site.port, p));
            expect.soft(res?.status() === 200 || p === "/404.html", `${p}: renders`).toBe(true);
            expect.soft(await page.locator("h1").count(), `${p}: h1 rendered`).toBe(1);
            const r = await tabThrough(page, mode === "forcedColors");
            expect.soft(r.invisible, `${p} [${mode}]: focus indicator missing on`).toEqual([]);
            const axe = await runAxe(page);
            expect.soft(violationsSummary(axe.violations), `${p} [${mode}] axe`).toBe("");
          }
        });
      });
    }

    for (const scheme of ["light", "dark"] as const) {
      test(`axe (${scheme}) wcag2a/aa/21aa/22aa: zero violations`, async ({ browser, request }) => {
        const paths = await pagesOf(request, site.port);
        await withJs(browser, { colorScheme: scheme }, async (page) => {
          for (const p of paths) {
            await page.goto(url(site.port, p));
            const axe = await runAxe(page);
            expect.soft(violationsSummary(axe.violations), `${site.name} ${p} [${scheme}] axe`).toBe("");
          }
        });
      });
    }
  });
}

test("print: /cv/ hides nav and footer, shows main", async ({ browser }) => {
  await withJs(browser, {}, async (page) => {
    await page.goto(url(PORTS.personal, "/cv/"));
    await page.emulateMedia({ media: "print" });
    await expect(page.locator("main")).toBeVisible();
    await expect(page.locator("nav").first()).toBeHidden();
    await expect(page.locator("footer").first()).toBeHidden();
    // sanity: on screen the same elements are visible
    await page.emulateMedia({ media: "screen" });
    await expect(page.locator("nav").first()).toBeVisible();
    await expect(page.locator("footer").first()).toBeVisible();
  });
});
