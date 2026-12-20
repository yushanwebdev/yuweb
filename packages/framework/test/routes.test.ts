import assert from "node:assert/strict";
import { describe, test } from "node:test";
import * as fc from "fast-check";
import { outputPathToRoute, relativeHref, routeToOutputPath, validateOrigin, validateRoute } from "../src/routes.ts";

describe("routes mapping", () => {
  const table: readonly (readonly [string, string])[] = [
    ["/", "index.html"], ["/projects/", "projects/index.html"], ["/feed.xml", "feed.xml"], ["/404.html", "404.html"],
    ["/a/b/c/", "a/b/c/index.html"], ["/a/b.min.js", "a/b.min.js"], ["/assets/modules/x.js", "assets/modules/x.js"],
  ];
  for (const [route, path] of table) {
    test(`${route} <-> ${path}`, () => {
      assert.equal(routeToOutputPath(route), path);
      assert.equal(outputPathToRoute(path), route);
    });
  }
  test("outputPathToRoute: index files map to directory routes", () => {
    assert.equal(outputPathToRoute("index.html"), "/");
    assert.equal(outputPathToRoute("a/index.html"), "/a/");
    assert.equal(outputPathToRoute("a/b.html"), "/a/b.html");
  });
  test("ambiguous route without trailing slash or extension is rejected", () => {
    assert.throws(() => routeToOutputPath("/about"), /ambiguous route.*\/about\/ or \/about\.html/);
    assert.throws(() => routeToOutputPath("/a/b"), /ambiguous/);
  });
  const bad = ["", "about/", "/a//b", "//", "/a/./b", "/a/../b", "/..", "/a b/", "/a?x=1", "/a#x", "/é/", "/a\\b/", "/a%20b/", "/a/b//"];
  for (const route of bad) {
    test(`rejects route ${JSON.stringify(route)}`, () => assert.throws(() => validateRoute(route), /invalid route/));
  }
  test("validateOrigin", () => {
    validateOrigin("https://example.com");
    validateOrigin("http://localhost:8080");
    for (const o of ["example.com", "https://example.com/", "https://example.com/x", "https://example.com?x", "ftp://x.test", "https://Example.com", ""]) {
      assert.throws(() => validateOrigin(o), /invalid origin/, o);
    }
  });
});

describe("relativeHref", () => {
  const examples: readonly (readonly [string, string, string])[] = [
    ["/projects/", "/", "../"],
    ["/", "/projects/", "projects/"],
    ["/writing/a/", "/writing/b/#x", "../b/#x"],
    ["/projects/", "/styles.css", "../styles.css"],
    ["/a/", "/a/", "./"],
    ["/a.html", "/a.html", "a.html"],
    ["/a/", "#top", "#top"],
    ["/a/", "/a/#top", "#top"],
    ["/a/", "/a/?q=1", "?q=1"],
    ["/a.html", "/", "./"],
    ["/x/y.html", "/x/", "./"],
    ["/", "/", "./"],
    ["/a/b/c/", "/a/d/", "../../d/"],
  ];
  for (const [from, to, want] of examples) {
    test(`${from} -> ${to} = ${want}`, () => assert.equal(relativeHref(from, to), want));
  }
  const segment = fc.stringMatching(/^[A-Za-z0-9._~-]{1,5}$/).filter((s) => s !== "." && s !== "..");
  const route = fc.tuple(fc.array(segment, { maxLength: 4 }), fc.boolean()).map(([segs, slash]) =>
    segs.length === 0 ? "/" : `/${segs.join("/")}${slash ? "/" : ""}`);
  const suffix = fc.oneof(
    fc.constant(""),
    fc.stringMatching(/^[A-Za-z0-9_-]{0,5}$/).map((f) => `#${f}`),
    fc.stringMatching(/^[A-Za-z0-9_=&-]{0,5}$/).map((q) => `?${q}`),
    fc.tuple(fc.stringMatching(/^[A-Za-z0-9_=&-]{0,5}$/), fc.stringMatching(/^[A-Za-z0-9_-]{0,5}$/)).map(([q, f]) => `?${q}#${f}`),
  );
  test("resolving the relative href against the source route yields the target (property)", () => {
    fc.assert(fc.property(route, route, suffix, (a, b, s) => {
      const to = b + s;
      const rel = relativeHref(a, to);
      assert.equal(new URL(rel, `https://h${a}`).href, new URL(to, "https://h/").href, `${a} -> ${to} gave ${rel}`);
    }), { numRuns: 2000 });
  });
  test("bare fragments resolve to the current route (property)", () => {
    fc.assert(fc.property(route, fc.stringMatching(/^[A-Za-z0-9_-]{0,5}$/), (a, f) => {
      assert.equal(new URL(relativeHref(a, `#${f}`), `https://h${a}`).href, new URL(`${a}#${f}`, "https://h/").href);
    }));
  });
  test("invalid targets throw", () => {
    assert.throws(() => relativeHref("/a/", "about"), /invalid route/);
    assert.throws(() => relativeHref("a", "/"), /invalid route/);
  });
});
