import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { array, boolean, isoDate, literal, number, object, optional, slug, string, url } from "../src/schema.ts";

describe("schema", () => {
  test("string", () => {
    assert.equal(string()("x"), "x");
    assert.throws(() => string()(1, "a.b"), /^Error: a\.b: expected a string/);
    assert.throws(() => string({ minLength: 2 })("x"), /at least 2/);
    assert.throws(() => string({ maxLength: 1 })("xx"), /at most 1/);
    assert.throws(() => string({ pattern: /^a+$/g })("b"), /does not match/);
    const global = string({ pattern: /a/g });
    assert.equal(global("a"), "a");
    assert.equal(global("a"), "a"); // no lastIndex state leaks between calls
  });
  test("number", () => {
    assert.equal(number()(1.5), 1.5);
    assert.throws(() => number()(NaN), /finite/);
    assert.throws(() => number()("1"), /finite number/);
    assert.throws(() => number({ integer: true })(1.5), /integer/);
    assert.throws(() => number({ min: 1 })(0), />= 1/);
    assert.throws(() => number({ max: 1 })(2), /<= 1/);
  });
  test("boolean, literal, slug", () => {
    assert.equal(boolean()(false), false);
    assert.throws(() => boolean()("true"), /boolean/);
    const l = literal("a", 2, true);
    assert.equal(l(2), 2);
    assert.throws(() => l("b"), /expected one of "a", 2, true/);
    assert.equal(slug()("a-b-1"), "a-b-1");
    for (const bad of ["A", "a--b", "-a", "a-", "a b", ""]) assert.throws(() => slug()(bad), /does not match/);
  });
  test("isoDate requires a real calendar date", () => {
    assert.equal(isoDate()("2024-02-29"), "2024-02-29");
    for (const bad of ["2023-02-29", "2024-13-01", "2024-1-1", "2024-02-30", "x", "2024-00-10"]) {
      assert.throws(() => isoDate()(bad), /date/, bad);
    }
    assert.throws(() => isoDate()(20240101), /date string/);
  });
  test("url", () => {
    assert.equal(url()("https://a.example/x"), "https://a.example/x");
    assert.throws(() => url()("/relative"), /absolute http/);
    assert.throws(() => url()("javascript:alert(1)"), /absolute http/);
    assert.throws(() => url({ allowRelative: true })("javascript:alert(1)"), /http\(s\) URL or a relative/);
    assert.throws(() => url({ allowRelative: true })("mailto:a@b.c"), /http\(s\)/);
    assert.equal(url({ allowRelative: true })("/rel?x#y"), "/rel?x#y");
    assert.throws(() => url({ allowRelative: true })("a b"), /relative/);
    assert.throws(() => url()("http://"), /not a valid URL/);
  });
  test("optional / array with paths like projects[3].url", () => {
    const projects = object({ projects: array(object({ url: url(), note: optional(string()) })) });
    const ok = projects({ projects: [{ url: "https://a.example", note: undefined }, { url: "https://b.example", note: "n" }] });
    assert.equal(ok.projects.length, 2);
    assert.ok(!("note" in (ok.projects[0] as object)));
    assert.throws(
      () => projects({ projects: [{ url: "https://a.example" }, {}, {}, { url: "nope" }] }),
      /^Error: projects\[1\]\.url: /,
    );
    assert.throws(
      () => projects({ projects: [{ url: "https://a.example" }, { url: "https://a.example" }, { url: "https://a.example" }, { url: "nope" }] }),
      /^Error: projects\[3\]\.url: /,
    );
    assert.throws(() => array(string(), { minLength: 1 })([]), /at least 1/);
    assert.throws(() => array(string(), { maxLength: 1 })(["a", "b"]), /at most 1/);
    assert.throws(() => array(string())("x"), /array/);
  });
  test("object rejects unknown keys and non-plain objects; results are frozen and fresh", () => {
    const v = object({ a: string(), b: optional(number()) });
    assert.throws(() => v({ a: "x", c: 1 }), /^Error: c: unexpected key/);
    assert.throws(() => v([]), /object/);
    assert.throws(() => v(null), /object/);
    assert.throws(() => v(new Date()), /plain object/);
    assert.throws(() => v("s"), /object/);
    const input = { a: "x" };
    const out = v(input);
    assert.notEqual(out, input);
    assert.ok(Object.isFrozen(out));
    const arr = array(string())(["a"]);
    assert.ok(Object.isFrozen(arr));
    assert.throws(() => v({}), /^Error: a: /);
    assert.deepEqual(object({ n: object({ x: number() }) })({ n: { x: 1 } }), { n: { x: 1 } });
    assert.throws(() => object({ n: object({ x: number() }) })({ n: { x: "1" } }), /^Error: n\.x: /);
  });
});
