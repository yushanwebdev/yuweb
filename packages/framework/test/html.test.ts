import assert from "node:assert/strict";
import { describe, test } from "node:test";
import * as fc from "fast-check";
import { attrs, escapeAttr, escapeText, html, isHtml, renderToString, safeUrl, trusted } from "../src/html.ts";

const r = (h: ReturnType<typeof html>): string => renderToString(h);
const unescape = (s: string): string =>
  s.replace(/&(amp|lt|gt|quot|#39);/g, (_m, e: string) => ({ amp: "&", lt: "<", gt: ">", quot: '"', "#39": "'" })[e] as string);

describe("html text context", () => {
  test("escapes strings, passes Html through, keeps 0, omits null/undefined/false", () => {
    assert.equal(r(html`<p>${"<b>&\"'"}</p>`), "<p>&lt;b&gt;&amp;&quot;&#39;</p>");
    assert.equal(r(html`<p>${trusted("<b>x</b>")}</p>`), "<p><b>x</b></p>");
    assert.equal(r(html`<p>${0}</p>`), "<p>0</p>");
    assert.equal(r(html`<p>${5n}</p>`), "<p>5</p>");
    assert.equal(r(html`<p>${null}${undefined}${false}</p>`), "<p></p>");
    assert.equal(r(html`<ul>${["a", 1, html`<li>x</li>`, null, ["<"]]}</ul>`), "<ul>a1<li>x</li>&lt;</ul>");
    assert.equal(r(html`<title>${"</title><script>"}</title>`), "<title>&lt;/title&gt;&lt;script&gt;</title>");
    assert.equal(r(html`<textarea>${"<&"}</textarea>`), "<textarea>&lt;&amp;</textarea>");
  });
  test("throws on true, non-finite numbers, objects, functions, symbols", () => {
    assert.throws(() => html`<p>${true}</p>`, TypeError);
    assert.throws(() => html`<p>${NaN}</p>`, TypeError);
    assert.throws(() => html`<p>${Infinity}</p>`, TypeError);
    assert.throws(() => html`<p>${{}}</p>`, TypeError);
    assert.throws(() => html`<p>${() => 1}</p>`, TypeError);
    assert.throws(() => html`<p>${Symbol("x")}</p>`, TypeError);
    assert.throws(() => html`<p>${[true]}</p>`, TypeError);
    assert.throws(() => html`<p>${attrs({ a: "b" })}</p>`, TypeError);
  });
  test("isHtml / renderToString", () => {
    assert.ok(isHtml(html`<p></p>`));
    assert.ok(!isHtml("<p></p>"));
    assert.ok(!isHtml({}));
    assert.throws(() => renderToString("x" as never), TypeError);
  });
  test("template parsing is cached per call site and stays correct across calls", () => {
    const f = (x: string) => r(html`<a href="/x/${x}">${x}</a>`);
    assert.equal(f("a"), '<a href="/x/a">a</a>');
    assert.equal(f("<"), '<a href="/x/&lt;">&lt;</a>');
  });
});

describe("html attribute context", () => {
  test("quoted values are escaped; numbers allowed", () => {
    assert.equal(r(html`<a title="${'"><script>'}">x</a>`), '<a title="&quot;&gt;&lt;script&gt;">x</a>');
    assert.equal(r(html`<a title='${"'x"}'>x</a>`), "<a title='&#39;x'>x</a>");
    assert.equal(r(html`<input value="${0}">`), '<input value="0">');
    assert.equal(r(html`<input value="a${1}b${"c"}">`), '<input value="a1bc">');
  });
  test("throws for null/undefined/true/false/Html/objects/NaN in a quoted attribute", () => {
    assert.throws(() => html`<a title="${null}">`, TypeError);
    assert.throws(() => html`<a title="${undefined}">`, TypeError);
    assert.throws(() => html`<a title="${true}">`, TypeError);
    assert.throws(() => html`<a title="${false}">`, TypeError);
    assert.throws(() => html`<a title="${trusted("x")}">`, TypeError);
    assert.throws(() => html`<a title="${{}}">`, TypeError);
    assert.throws(() => html`<a title="${NaN}">`, TypeError);
  });
  test("unquoted attribute values, attribute names and tag names throw", () => {
    assert.throws(() => html`<a title=${"x"}>`, /unquoted/);
    assert.throws(() => html`<a data-${"k"}="1">`, /attribute name/);
    assert.throws(() => html`<${"div"}>`, /tag name/);
    assert.throws(() => html`<div></${"div"}>`, /tag name/);
    assert.throws(() => html`<div ${"x"}>`, TypeError);
  });
  test("style and srcdoc interpolation rejected", () => {
    assert.throws(() => html`<p style="color:${"red"}">`, /style/);
    assert.throws(() => html`<iframe srcdoc="${"<p>"}">`, /srcdoc/);
    assert.equal(r(html`<p style="color:red">x</p>`), '<p style="color:red">x</p>');
  });
  test("script, style and comment interpolation rejected", () => {
    assert.throws(() => html`<script>var a = ${"x"};</script>`, /script/);
    assert.throws(() => html`<style>a{color:${"x"}}</style>`, /style/);
    assert.throws(() => html`<!-- ${"x"} -->`, /comment/);
    assert.equal(r(html`<script>var a = 1;</script><p>${"ok"}</p>`), "<script>var a = 1;</script><p>ok</p>");
  });
  test("on* attributes rejected statically and via attrs()", () => {
    assert.throws(() => html`<a onclick="x()">x</a>`, /event handler/);
    assert.throws(() => html`<a ONCLICK="x()">x</a>`, /event handler/);
    assert.throws(() => html`<a onload='x()' title="${"t"}">x</a>`, /event handler/);
    assert.throws(() => attrs({ onclick: "x()" }), /event handler/);
    assert.throws(() => attrs({ OnMouseOver: "x()" }), /event handler/);
    assert.throws(() => attrs({ srcdoc: "<p>" }), /srcdoc/);
    assert.throws(() => attrs({ "bad name": "x" }), /invalid attribute name/);
  });
  test("static URL attribute values are checked", () => {
    assert.throws(() => html`<a href="javascript:alert(1)">x</a>`, /unsafe URL scheme/);
    assert.throws(() => html`<img src="data:text/html,x">`, /unsafe URL scheme/);
    assert.throws(() => html`<a href=javascript:alert(1)>x</a>`, /unsafe URL scheme/);
    assert.equal(r(html`<a href="/ok">x</a>`), '<a href="/ok">x</a>');
  });
  test("a scheme assembled across static and interpolated parts is rejected", () => {
    assert.throws(() => html`<a href="java${"script:alert(1)"}">x</a>`, /unsafe URL scheme/);
    assert.throws(() => html`<a href="${"javascript"}:alert(1)">x</a>`, /unsafe URL scheme/);
    assert.throws(() => html`<a href="${"javascript"}${":alert(1)"}">x</a>`, /unsafe URL scheme/);
    assert.equal(r(html`<a href="/p/${"a:b"}">x</a>`), '<a href="/p/a:b">x</a>');
  });
  test("srcset candidates are checked", () => {
    assert.equal(r(html`<img srcset="${"a.png 1x, b.png 2x"}">`), '<img srcset="a.png 1x, b.png 2x">');
    assert.throws(() => html`<img srcset="${"a.png 1x, javascript:alert(1) 2x"}">`, /unsafe URL scheme/);
    assert.throws(() => html`<img srcset="a.png 1x, javascript:alert(1) 2x">`, /unsafe URL scheme/);
    assert.throws(() => attrs({ srcset: "a.png 1x,data:text/html,x 2x" }), /unsafe URL scheme/);
  });
  test("attrs() inside a tag", () => {
    const a = attrs({ href: "/x?a=1&b=2", disabled: true, hidden: false, id: null, title: undefined, tabindex: 0, class: 'a"b' });
    assert.equal(r(html`<a${a}>x</a>`), '<a href="/x?a=1&amp;b=2" disabled tabindex="0" class="a&quot;b">x</a>');
    assert.equal(r(html`<a href="/x" ${null} ${undefined}>x</a>`), '<a href="/x" >x</a>'.replace(" >", "  >"));
    assert.throws(() => html`<a ${"id=x"}>`, TypeError);
    assert.throws(() => html`<a ${{ id: "x" }}>`, TypeError);
  });
  test("attrs(): aria-* false is kept, null omitted, booleans by presence, order preserved", () => {
    const a = attrs({ "aria-hidden": false, "aria-expanded": true, "aria-label": null, "aria-current": "page", z: "1", a: "2" });
    assert.equal(r(html`<p${a}>`), '<p aria-hidden="false" aria-expanded="true" aria-current="page" z="1" a="2">');
    assert.equal(r(html`<p${attrs({ "aria-hidden": false })}>`), '<p aria-hidden="false">');
    assert.equal(r(html`<p${attrs({ "data-x": false })}>`), "<p>");
    assert.equal(r(html`<input${attrs({ required: true })}>`), "<input required>");
  });
  test("attrs(): URL attributes checked", () => {
    assert.throws(() => attrs({ href: "javascript:alert(1)" }), /unsafe URL scheme/);
    assert.throws(() => attrs({ "xlink:href": "vbscript:x" }), /unsafe URL scheme/);
    assert.ok(attrs({ href: "https://example.com" }));
  });
});

describe("safeUrl", () => {
  const rejected = [
    "javascript:alert(1)", "JaVaScRiPt:alert(1)", "java\tscript:alert(1)", " javascript:alert(1)",
    "\u0000javascript:x", "java\nscript:x", "data:text/html,<script>", "vbscript:x", "file:///etc/passwd", "\u007fjavascript:x",
  ];
  for (const u of rejected) {
    test(`rejects ${JSON.stringify(u)}`, () => assert.throws(() => safeUrl(u), TypeError));
  }
  const allowed = [
    "http://a.example/", "https://a.example/x?y#z", "HTTPS://A.EXAMPLE", "mailto:a@b.c", "tel:+123", "/rel/path", "rel/path", "./x", "../x",
    "#frag", "?q=1", "//host/path", "", "a:b".replace("a", "1"),
  ];
  for (const u of allowed) {
    test(`allows ${JSON.stringify(u)}`, () => assert.equal(safeUrl(u), u));
  }
  test("entity text is not decoded: jav&#x09;ascript:x is a relative URL and is escaped", () => {
    const u = "jav&#x09;ascript:x";
    assert.equal(safeUrl(u), u);
    const out = r(html`<a href="${u}">x</a>`);
    assert.ok(out.includes("&amp;#x09;"), out);
    assert.equal(out, '<a href="jav&amp;#x09;ascript:x">x</a>');
  });
});

describe("escaping properties", () => {
  test("escapeText output never contains < > \" ' and every & starts a known entity", () => {
    fc.assert(fc.property(fc.string({ unit: "binary" }), (s) => {
      const e = escapeText(s);
      assert.ok(!/[<>"']/.test(e));
      for (const m of e.matchAll(/&/g)) {
        assert.ok(/^&(?:amp|lt|gt|quot|#39);/.test(e.slice(m.index)), e);
      }
      assert.equal(escapeAttr(s), e);
    }));
  });
  test("unescape(escapeText(s)) === s", () => {
    fc.assert(fc.property(fc.string({ unit: "binary" }), (s) => assert.equal(unescape(escapeText(s)), s)));
  });
  test("interpolated text never produces markup characters", () => {
    fc.assert(fc.property(fc.string(), (s) => {
      const out = r(html`<p>${s}</p>`);
      assert.ok(out.startsWith("<p>") && out.endsWith("</p>"));
      assert.ok(!/[<>]/.test(out.slice(3, -4)));
    }));
  });
});

describe("review additions", () => {
  test("an object built with a registered symbol is not Html and is rejected", () => {
    const forged = { [Symbol.for("yuweb.html")]: "<script>alert(1)</script>" };
    assert.equal(isHtml(forged), false);
    assert.throws(() => html`<p>${forged}</p>`, TypeError);
  });
  test("entity-encoded javascript: in static URL attribute text is rejected", () => {
    assert.throws(() => html`<a href="&#106;avascript:alert(1)">x</a>`, /unsafe URL scheme/);
    assert.throws(() => html`<a href="javascript&colon;alert(1)">x</a>`, /unsafe URL scheme/);
    assert.throws(() => html`<a href="java&Tab;script:alert(1)">x</a>`, /unsafe URL scheme/);
    assert.throws(() => html`<a href="&#x6A;avascript:${"alert(1)"}">x</a>`, /unsafe URL scheme/);
  });
  test("ordinary entities in static URLs stay allowed", () => {
    assert.equal(r(html`<a href="/s?a=1&amp;b=${"2"}">x</a>`), '<a href="/s?a=1&amp;b=2">x</a>');
  });
});
