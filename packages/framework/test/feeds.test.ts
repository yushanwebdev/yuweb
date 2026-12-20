import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { rss, sitemap } from "../src/feeds.ts";
import { escapeXml } from "../src/xml.ts";

const base = {
  title: "T & <Co>", description: 'd "q"', origin: "https://example.com", feedRoute: "/feed.xml", homeRoute: "/", lang: "en",
};
const items = [
  { title: "Old", route: "/w/old/", date: "2023-12-31", summary: "s1" },
  { title: "New <b>", route: "/w/new/", date: "2024-03-05", summary: "x & y" },
  { title: "Same day b", route: "/w/b/", date: "2024-03-05", summary: "" },
];

describe("escapeXml", () => {
  test("escapes the five characters and allows tab/LF/CR and astral characters", () => {
    assert.equal(escapeXml(`<a href="x">&'</a>\t\n\r😀`), "&lt;a href=&quot;x&quot;&gt;&amp;&apos;&lt;/a&gt;\t\n\r😀");
  });
  test("rejects characters not allowed in XML 1.0", () => {
    for (const bad of ["\u0000", "\u0008", "\u000b", "\u001f", "\ufffe", "\uffff", "\ud800", "\udc00", "a\ud83d"]) {
      assert.throws(() => escapeXml(bad), /not allowed in XML 1\.0/, JSON.stringify(bad));
    }
  });
});

describe("rss", () => {
  test("escaping, ordering (date desc, route), RFC 822 dates, atom self link", () => {
    const out = rss({ ...base, items });
    assert.ok(out.startsWith('<?xml version="1.0" encoding="UTF-8"?>\n<rss version="2.0" xmlns:atom='));
    assert.ok(out.includes("<title>T &amp; &lt;Co&gt;</title>"));
    assert.ok(out.includes("<description>d &quot;q&quot;</description>"));
    assert.ok(out.includes('<atom:link href="https://example.com/feed.xml" rel="self" type="application/rss+xml"/>'));
    assert.ok(out.includes("<title>New &lt;b&gt;</title>"));
    assert.ok(out.includes("<pubDate>Tue, 05 Mar 2024 00:00:00 GMT</pubDate>"));
    assert.ok(out.includes("<pubDate>Sun, 31 Dec 2023 00:00:00 GMT</pubDate>"));
    assert.ok(out.includes("<lastBuildDate>Tue, 05 Mar 2024 00:00:00 GMT</lastBuildDate>"));
    const order = [...out.matchAll(/<link>https:\/\/example\.com(\/w\/[a-z]+\/)<\/link>/g)].map((m) => m[1]);
    assert.deepEqual(order, ["/w/b/", "/w/new/", "/w/old/"]);
    assert.ok(out.endsWith("</rss>\n"));
  });
  test("deterministic: no current time, independent of input order, identical across runs and fake clocks", () => {
    const first = rss({ ...base, items });
    const RealDate = globalThis.Date;
    // A fake clock that jumps by decades must not change the output.
    class FakeDate extends RealDate {
      constructor(...args: unknown[]) {
        super(...((args.length === 0 ? [4102444800000] : args) as [number]));
      }
      static override now(): number { return 4102444800000; }
    }
    globalThis.Date = FakeDate as unknown as DateConstructor;
    try {
      assert.equal(rss({ ...base, items: [...items].reverse() }), first);
    } finally {
      globalThis.Date = RealDate;
    }
    assert.equal(rss({ ...base, items }), first);
    assert.ok(!first.includes(String(new RealDate().getUTCFullYear() + 1)));
  });
  test("no items => no lastBuildDate", () => {
    assert.ok(!rss({ ...base, items: [] }).includes("lastBuildDate"));
  });
  test("validates origin, routes and dates", () => {
    assert.throws(() => rss({ ...base, origin: "https://example.com/", items }), /invalid origin/);
    assert.throws(() => rss({ ...base, items: [{ title: "x", route: "nope", date: "2024-01-01", summary: "" }] }), /invalid route/);
    assert.throws(() => rss({ ...base, items: [{ title: "x", route: "/a/", date: "2024-02-31", summary: "" }] }), /items\[0\]\.date/);
    assert.throws(() => rss({ ...base, title: "bad\u0000", items }), /not allowed in XML/);
  });
});

describe("sitemap", () => {
  test("sorted, deduplicated, absolute, no lastmod", () => {
    const out = sitemap({ origin: "https://example.com", routes: ["/b/", "/", "/a/?"].slice(0, 2).concat(["/a/", "/b/"]) });
    assert.equal(out, [
      '<?xml version="1.0" encoding="UTF-8"?>',
      '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
      "<url><loc>https://example.com/</loc></url>",
      "<url><loc>https://example.com/a/</loc></url>",
      "<url><loc>https://example.com/b/</loc></url>",
      "</urlset>",
      "",
    ].join("\n"));
    assert.ok(!out.includes("lastmod"));
  });
  test("validates", () => {
    assert.throws(() => sitemap({ origin: "example.com", routes: [] }), /invalid origin/);
    assert.throws(() => sitemap({ origin: "https://example.com", routes: ["a"] }), /invalid route/);
  });
});
