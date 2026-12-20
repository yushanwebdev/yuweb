// Contact form against the test server on :4302 (personal-form build), JavaScript disabled
// (default project setting): validation here is native HTML constraint validation + the server.
import { test, expect } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { PORTS, url } from "../support/ports.ts";
import { runAxe, violationsSummary } from "./helpers.ts";

const BASE = (p: string) => url(PORTS.form, p);

test.describe("contact form", () => {
  // Each test gets its own id (cookie + header) so POST counts are isolated between tests and
  // between the three browser projects running in parallel.
  let tid = "";
  test.beforeEach(async ({ context, request }) => {
    tid = randomUUID();
    await context.addCookies([{ name: "tid", value: tid, url: BASE("/") }]);
    await request.post(BASE(`/__test/reset?id=${tid}`));
  });
  const posts = async (request: import("@playwright/test").APIRequestContext): Promise<number> => {
    const r = await request.get(BASE(`/__test/posts?id=${tid}`));
    return ((await r.json()) as { count: number }).count;
  };

  test("form markup per spec", async ({ page }) => {
    await page.goto(BASE("/contact/"));
    const form = page.locator("form");
    await expect(form).toHaveCount(1);
    await expect(form).toHaveAttribute("method", /post/i);
    await expect(form).toHaveAttribute("action", "/contact/");
    await expect(page.locator("a[href='mailto:you@example.com']")).toBeVisible();
    const email = page.locator("#email");
    await expect(email).toHaveAttribute("type", "email");
    await expect(email).toHaveAttribute("autocomplete", "email");
    await expect(email).toHaveAttribute("required", "");
    await expect(page.locator("#name")).toHaveAttribute("autocomplete", "name");
    await expect(page.locator("#name")).not.toHaveAttribute("required", "");
    await expect(page.locator("#message")).toHaveAttribute("maxlength", "2000");
    await expect(page.locator("#message")).toHaveAttribute("required", "");
    for (const id of ["name", "email", "message"]) {
      await expect(page.locator(`label[for="${id}"]`), `label for ${id}`).toBeVisible();
    }
  });

  test("empty submit and malformed email never reach the server", async ({ page, request }) => {
    await page.goto(BASE("/contact/"));
    const submit = page.locator("form button[type=submit], form input[type=submit], form button:not([type])").first();
    await submit.click();
    await page.waitForTimeout(300);
    expect(page.url()).toBe(BASE("/contact/"));
    expect(await posts(request), "empty submit").toBe(0);

    await page.locator("#email").fill("not-an-email");
    await page.locator("#message").fill("hello");
    await submit.click();
    await page.waitForTimeout(300);
    expect(page.url()).toBe(BASE("/contact/"));
    expect(await posts(request), "malformed email").toBe(0);
  });

  test("valid submission with hostile + non-ASCII input: exactly one POST, lands on /contact/sent/, reload does not re-POST", async ({ page, request }) => {
    await page.goto(BASE("/contact/"));
    await page.locator("#name").fill(`<script>&"' Zoë 日本`);
    await page.locator("#email").fill("zoe@example.com");
    await page.locator("#message").fill(`<script>alert(1)</script> & "quotes" 'single' — héllo 日本語 ✓`);
    await Promise.all([
      page.waitForURL("**/contact/sent/"),
      page.locator("form button[type=submit], form input[type=submit], form button:not([type])").first().click(),
    ]);
    expect(page.url()).toBe(BASE("/contact/sent/"));
    expect(await posts(request)).toBe(1);
    await page.reload();
    expect(page.url()).toBe(BASE("/contact/sent/"));
    expect(await posts(request), "reload of /contact/sent/ must not POST again").toBe(1);
    await expect(page.locator("h1")).toHaveCount(1);
  });

  test("server-side validation: 422 page is accessible and escaped", async ({ page, request, browser }) => {
    const emailIn = `x<b>"'&@example.com`;
    const res = await request.post(BASE("/contact/"), {
      form: { name: "Ann", email: emailIn },
      headers: { "x-test-id": tid },
    });
    expect(res.status()).toBe(422);
    const body = await res.text();
    expect(body, "email value escaped").toContain(`value="x&lt;b&gt;&quot;&#39;&amp;@example.com"`);
    expect(body, "no raw <b> from input").not.toContain("<b>");
    expect(body).toMatch(/<h2[^>]*>There is a problem<\/h2>/);

    // Render the real 422 body in a JS-enabled page at the real URL (so the relative stylesheet loads)
    // and inspect the DOM and run axe.
    const context = await browser.newContext({ javaScriptEnabled: true });
    const p = await context.newPage();
    await p.route(BASE("/contact/"), (route) => route.fulfill({ status: 422, contentType: "text/html; charset=utf-8", body }));
    await p.goto(BASE("/contact/"));
    const msg = p.locator("#message");
    await expect(msg).toHaveAttribute("aria-invalid", "true");
    await expect(msg).toHaveAttribute("aria-describedby", "message-error");
    await expect(p.locator("#message-error")).toHaveCount(1);
    await expect(p.locator("#email")).not.toHaveAttribute("aria-invalid", "true");
    await expect(p.locator("#email")).toHaveValue(emailIn);
    await expect(p.locator("#name")).toHaveValue("Ann");
    const summaryLink = p.locator("main a[href='#message']");
    await expect(summaryLink).toHaveCount(1);
    const firstIsSummary = await p.evaluate(() => {
      const first = document.querySelector("main")?.firstElementChild;
      return !!first && /There is a problem/.test(first.textContent ?? "") && !!first.querySelector("a[href='#message']");
    });
    expect(firstIsSummary, "error summary is the first thing in <main>").toBe(true);
    const axe = await runAxe(p);
    expect(violationsSummary(axe.violations), "axe on 422 page").toBe("");
    await context.close();
    void page;
  });

  test("method handling and limits", async ({ request }) => {
    const put = await request.put(BASE("/contact/"), { data: "x" });
    expect(put.status()).toBe(405);
    expect(put.headers()["allow"] ?? "").toMatch(/POST/);
    const del = await request.delete(BASE("/contact/"));
    expect(del.status()).toBe(405);
    const big = await request.post(BASE("/contact/"), { form: { message: "x".repeat(20 * 1024), email: "a@b.co" }, headers: { "x-test-id": tid } });
    expect(big.status(), "body > 16 KB").toBe(413);
    const get = await request.get(BASE("/contact/"));
    expect(get.status()).toBe(200);
  });

  test("overlong message is rejected server-side even if the browser is bypassed", async ({ request }) => {
    const res = await request.post(BASE("/contact/"), { form: { email: "a@b.co", message: "x".repeat(2001) }, headers: { "x-test-id": tid } });
    expect(res.status()).toBe(422);
    const ok = await request.post(BASE("/contact/"), { form: { email: "a@b.co", message: "x".repeat(2000) }, headers: { "x-test-id": tid }, maxRedirects: 0 });
    expect(ok.status()).toBe(303);
    expect(ok.headers()["location"]).toBe("/contact/sent/");
  });
});
