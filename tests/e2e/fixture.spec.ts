import { test, expect } from "@playwright/test";
import { PORTS, url } from "../support/ports.ts";
import { crawl, withJs } from "./helpers.ts";

const F = (p: string) => url(PORTS.fixture, p);

test.describe("fixture site, JavaScript disabled", () => {
  test("generated pages and hand-written /about.html both serve", async ({ page, request }) => {
    const { pages } = await crawl(request, PORTS.fixture, ["/about.html", "/404.html"]);
    expect([...pages.keys()]).toEqual(expect.arrayContaining(["/", "/about.html", "/recipes/", "/faq/", "/filter/", "/contact/"]));
    await page.goto(F("/about.html"));
    await expect(page.locator("h1")).toHaveCount(1);
    await expect(page.locator("link[rel=stylesheet]")).toHaveCount(1);
    await page.goto(F("/recipes/"));
    await expect(page.locator("h1")).toHaveCount(1);
    const missing = await request.get(F("/does-not-exist/"));
    expect(missing.status()).toBe(404);
  });

  test("/faq/: <details name> is exclusive (or, if unsupported, all stay usable)", async ({ page }) => {
    await page.goto(F("/faq/"));
    const details = page.locator("details[name]");
    const n = await details.count();
    expect(n).toBeGreaterThanOrEqual(2);
    // Check the reflected `open` attribute, not the JS property: with scripting
    // disabled, Firefox does not let Playwright read page JS properties.
    await details.nth(0).locator("summary").click();
    await expect(details.nth(0)).toHaveAttribute("open");
    await details.nth(1).locator("summary").click();
    await expect(details.nth(1)).toHaveAttribute("open");
    const firstOpen = (await details.nth(0).getAttribute("open")) !== null;
    if (!firstOpen) {
      await expect(page.locator("details[open]")).toHaveCount(1);
    } else {
      // Engine without exclusive-accordion support: every panel must remain operable.
      await expect(details.nth(0).locator("p")).toBeVisible();
      await expect(details.nth(1).locator("p")).toBeVisible();
    }
  });

  test("/filter/: radios filter via :has() with no JS", async ({ page }) => {
    await page.goto(F("/filter/"));
    const items = page.locator("ul.items > li");
    const total = await items.count();
    expect(total).toBeGreaterThan(2);
    await expect(items.locator("visible=true")).toHaveCount(total);
    const kinds = await items.evaluateAll((els) => [...new Set(els.map((e) => e.getAttribute("data-kind") ?? ""))]);
    expect(kinds.length).toBeGreaterThan(1);
    const ids: Record<string, string> = { vegetarian: "f-veg", meat: "f-meat", sweet: "f-sweet" };
    let filtered = 0;
    for (const kind of kinds) {
      const id = ids[kind.toLowerCase()];
      if (!id) continue;
      await page.locator(`label[for="${id}"]`).click();
      const expectedVisible = await items.evaluateAll((els, k) => els.filter((e) => e.getAttribute("data-kind") === k).length, kind);
      await expect(items.locator("visible=true"), `filter ${kind}`).toHaveCount(expectedVisible);
      filtered++;
    }
    expect(filtered, "at least one kind-specific filter exercised").toBeGreaterThan(0);
    await page.locator('label[for="f-all"]').click();
    await expect(items.locator("visible=true")).toHaveCount(total);
  });
});

test.describe("copy-email battery, JavaScript enabled", () => {
  test("exactly one button, copies, survives back/forward, survives blocked module", async ({ browser, browserName }) => {
    await withJs(
      browser,
      browserName === "chromium" ? { permissions: ["clipboard-read", "clipboard-write"] } : {},
      async (page) => {
        await page.goto(F("/contact/"));
        const link = page.locator("a[data-copy-email]");
        await expect(link).toHaveAttribute("href", /^mailto:/);
        const button = page.getByRole("button", { name: "Copy address" });
        await expect(button).toHaveCount(1);
        await expect(page.locator("[role=status]")).toHaveCount(1);
        const adjacent = await link.evaluate((a) => {
          let n: Node | null = a.nextSibling;
          while (n && n.nodeType === Node.TEXT_NODE && (n.textContent ?? "").trim() === "") n = n.nextSibling;
          return (n as HTMLElement | null)?.tagName ?? null;
        });
        expect(adjacent, "button sits next to the mailto link").toBe("BUTTON");
        const address = ((await link.getAttribute("href")) ?? "").replace(/^mailto:/, "");

        const status = page.locator("[role=status]");
        const before = (await status.textContent()) ?? "";
        await button.click();
        await expect.poll(async () => (await status.textContent()) ?? "", { message: "status region changes after click" }).not.toBe(before);
        if (browserName === "chromium") {
          expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(address);
        }

        // back/forward (bfcache or plain reload): still exactly one button
        await page.goto(F("/about.html"));
        await page.goBack();
        await expect(page.getByRole("button", { name: "Copy address" })).toHaveCount(1);
        await page.goForward();
        await page.goBack();
        await expect(page.getByRole("button", { name: "Copy address" })).toHaveCount(1);
        await expect(page.locator("a[data-copy-email]")).toHaveCount(1);
      },
    );
  });

  test("module blocked: no button, mailto link intact", async ({ browser }) => {
    await withJs(browser, {}, async (page) => {
      await page.route("**/assets/modules/**", (r) => r.abort());
      await page.goto(F("/contact/"));
      await expect(page.getByRole("button", { name: "Copy address" })).toHaveCount(0);
      const link = page.locator("a[data-copy-email]");
      await expect(link).toBeVisible();
      await expect(link).toHaveAttribute("href", /^mailto:[^"]+@/);
    });
  });

  test("no other fixture page requests any .js file", async ({ browser, request }) => {
    const { pages } = await crawl(request, PORTS.fixture, ["/about.html", "/404.html"]);
    await withJs(browser, {}, async (page) => {
      const js: string[] = [];
      page.on("request", (r) => { if (/\.m?js(\?|$)/.test(new URL(r.url()).pathname) || r.resourceType() === "script") js.push(`${r.url()} (from ${page.url()})`); });
      for (const p of [...pages.keys()].sort()) {
        if (p === "/contact/") continue;
        await page.goto(F(p));
      }
      expect(js).toEqual([]);
      js.length = 0;
      await page.goto(F("/contact/"));
      expect(js.length, "/contact/ does load its module").toBeGreaterThan(0);
    });
  });
});
