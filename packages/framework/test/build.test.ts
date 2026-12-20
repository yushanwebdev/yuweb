import assert from "node:assert/strict";
import { cp, mkdir, mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, describe, test } from "node:test";
import { fileURLToPath } from "node:url";
import { build } from "../src/build.ts";
import { listFiles } from "../src/content.ts";

const fixtures = fileURLToPath(new URL("./fixtures/", import.meta.url));
const fx = (name: string): string => join(fixtures, name);
const dirs: string[] = [];
const tmp = async (): Promise<string> => {
  const d = await mkdtemp(join(tmpdir(), "yuweb-build-"));
  dirs.push(d);
  return d;
};
/** Temp sites live inside the package so `@yuweb/framework` resolves through the workspace link. */
const tmpSite = async (): Promise<string> => {
  const d = await mkdtemp(join(fileURLToPath(new URL("./", import.meta.url)), ".tmp-site-"));
  dirs.push(d);
  return d;
};
after(async () => { for (const d of dirs) await rm(d, { recursive: true, force: true }); });

describe("build: zero-config static site", () => {
  test("a directory with only static/ builds and copies bytes unchanged", async () => {
    const out = join(await tmp(), "out");
    const result = await build({ siteDir: fx("static-only"), outDir: out });
    assert.deepEqual(result.manifest.map((m) => m.path), ["index.html"]);
    assert.deepEqual(result.pages, []);
    assert.deepEqual(await readFile(join(out, "index.html")), await readFile(join(fx("static-only"), "static/index.html")));
  });
  test("a directory with no static/, routes/ or config builds an empty output", async () => {
    const site = await tmpSite();
    const out = join(await tmp(), "out");
    const result = await build({ siteDir: site, outDir: out });
    assert.deepEqual(result.manifest, []);
    assert.deepEqual(await readdir(out), []);
  });
  test("a missing site directory fails", async () => {
    await assert.rejects(build({ siteDir: join(await tmp(), "nope"), outDir: join(await tmp(), "o") }), /site directory not found/);
  });
});

describe("build: basic site", () => {
  test("maps routes to files, keeps authored bytes, emits the feed with origin", async () => {
    const out = join(await tmp(), "out");
    const result = await build({ siteDir: fx("basic"), outDir: out });
    assert.deepEqual(result.pages.map((p) => [p.route, p.path]), [
      ["/", "index.html"], ["/404.html", "404.html"], ["/about/", "about/index.html"],
      ["/blog/hello/", "blog/hello/index.html"], ["/blog/world/", "blog/world/index.html"],
    ]);
    assert.deepEqual(result.manifest.map((m) => m.path), [
      "404.html", "about/index.html", "blog/hello/index.html", "blog/world/index.html", "feed.xml", "files/data.bin",
      "index.html", "static-page.html", "styles.css",
    ]);
    for (const f of ["styles.css", "static-page.html", "files/data.bin"]) {
      assert.deepEqual(await readFile(join(out, f)), await readFile(join(fx("basic"), "static", f)), f);
    }
    const hello = await readFile(join(out, "blog/hello/index.html"), "utf8");
    assert.ok(hello.includes('<link rel="stylesheet" href="../../styles.css">'));
    assert.ok(hello.includes('<link rel="canonical" href="https://example.test/blog/hello/">'));
    assert.ok(hello.includes('<a href="../../static-page.html">'));
    const about = await readFile(join(out, "about/index.html"), "utf8");
    assert.ok(about.includes("<title>About &lt;&amp;&gt;</title>"));
    assert.ok(about.includes('<a href="#top">'));
    const index = await readFile(join(out, "index.html"), "utf8");
    assert.ok(index.includes('href="blog/hello/#top"'));
    assert.ok(index.includes("<p>6 pages</p>"), "ctx.routes = 5 generated pages + 1 authored .html");
    assert.match(await readFile(join(out, "feed.xml"), "utf8"), /<link>https:\/\/example\.test\/blog\/hello\/<\/link>/);
  });
  test("no absolute path leaks into the output", async () => {
    const out = join(await tmp(), "out");
    await build({ siteDir: fx("basic"), outDir: out });
    for (const f of await listFiles(out, { recursive: true })) {
      if (f.endsWith(".bin")) continue;
      const text = await readFile(join(out, f), "utf8");
      assert.ok(!text.includes(fx("basic")) && !text.includes(out), f);
    }
  });
  test("building the same site into two outDirs gives identical manifests; --manifest is written", async () => {
    const a = join(await tmp(), "out-a");
    const b = join(await tmp(), "deeper", "out-b");
    const manifestPath = join(await tmp(), "m", "manifest.json");
    const ra = await build({ siteDir: fx("basic"), outDir: a, manifestPath });
    const rb = await build({ siteDir: fx("basic"), outDir: b });
    assert.deepEqual(ra.manifest, rb.manifest);
    const text = await readFile(manifestPath, "utf8");
    assert.ok(text.endsWith("]\n"));
    assert.deepEqual(JSON.parse(text), ra.manifest);
  });
  test("manifest path inside outDir is rejected before anything is written", async () => {
    const out = join(await tmp(), "out");
    await assert.rejects(build({ siteDir: fx("basic"), outDir: out, manifestPath: join(out, "m.json") }), /outside the output directory/);
    await assert.rejects(readdir(out), /ENOENT/);
  });
  test("outDir guard refuses siteDir itself, its static/ and routes/ and parents", async () => {
    const site = await tmpSite();
    await cp(fx("basic"), site, { recursive: true });
    await assert.rejects(build({ siteDir: site, outDir: site }), /refusing to write output/);
    await assert.rejects(build({ siteDir: site, outDir: join(site, "static") }), /refusing to write output/);
    await assert.rejects(build({ siteDir: site, outDir: join(site, "routes", "x") }), /refusing to write output/);
    await assert.rejects(build({ siteDir: site, outDir: join(site, "..") }), /refusing to write output/);
    assert.ok((await readdir(join(site, "static"))).includes("styles.css"));
    const result = await build({ siteDir: site });
    assert.ok(result.manifest.length > 0);
    assert.ok((await readdir(join(site, "dist"))).includes("index.html"));
  });
});

describe("build: failures", () => {
  test("a broken href fails and names the route and the target; old output is kept", async () => {
    const out = join(await tmp(), "out");
    await mkdir(out);
    await writeFile(join(out, "keep.txt"), "keep");
    await assert.rejects(build({ siteDir: fx("broken-link"), outDir: out }), /route \/: broken link to \/missing-target\//);
    assert.equal(await readFile(join(out, "keep.txt"), "utf8"), "keep");
  });
  test("a page containing <script without modules fails", async () => {
    await assert.rejects(
      build({ siteDir: fx("script-without-module"), outDir: join(await tmp(), "o") }),
      /route \/ .*page contains <script but does not opt into any module/,
    );
  });
  test("two route files defining one route fail, naming both files", async () => {
    await assert.rejects(
      build({ siteDir: fx("duplicate-route"), outDir: join(await tmp(), "o") }),
      /route \/about\/ is defined twice: routes\/about(\.ts|\/index\.ts) and routes\/about(\.ts|\/index\.ts)/,
    );
  });
  test("a site without the page's doctype, bad exports and bad dynamic params report all problems", async () => {
    const site = await tmpSite();
    await mkdir(join(site, "routes"), { recursive: true });
    const fw = 'import { html, page, dynamicPage, file } from "@yuweb/framework";\n';
    await writeFile(join(site, "routes/index.ts"), `${fw}export default page({ render: () => html\`<p>no doctype</p>\` });\n`);
    await writeFile(join(site, "routes/bad.ts"), "export default { not: 'a def' };\n");
    await writeFile(join(site, "routes/[slug].ts"), `${fw}export default dynamicPage({ entries: () => [{ params: { slug: "a/b" }, data: 1 }, { params: { other: "x" }, data: 1 }], render: () => html\`<p></p>\` });\n`);
    await writeFile(join(site, "routes/plain.ts"), `${fw}export default dynamicPage({ entries: () => [], render: () => html\`<p></p>\` });\n`);
    const err = await build({ siteDir: site, outDir: join(await tmp(), "o") }).then(() => undefined, (e: Error) => e);
    assert.ok(err);
    assert.match(err.message, /routes\/bad\.ts: must default-export/);
    assert.match(err.message, /routes\/plain\.ts: dynamicPage\(\) needs a \[param\]/);
    const second = join(await tmp(), "s");
    await rm(join(site, "routes/bad.ts"));
    await rm(join(site, "routes/plain.ts"));
    const err2 = await build({ siteDir: site, outDir: second }).then(() => undefined, (e: Error) => e);
    assert.ok(err2);
    assert.match(err2.message, /entries\(\)\[0\] param slug="a\/b" is not a valid route segment/);
    assert.match(err2.message, /entries\(\)\[1\] params must be exactly \{slug\}, got \{other\}/);
  });
  test("a page that does not render a document or an ambiguous route fails with all problems at once", async () => {
    const site = await tmpSite();
    await mkdir(join(site, "routes"), { recursive: true });
    const fw = 'import { html, page } from "@yuweb/framework";\n';
    await writeFile(join(site, "routes/index.ts"), `${fw}export default page({ render: () => html\`<p>no doctype</p>\` });\n`);
    await writeFile(join(site, "routes/feed.ts"), `${fw}export default page({ render: () => { throw new Error("boom"); } });\n`);
    await writeFile(join(site, "routes/page.json.ts"), `${fw}export default page({ render: () => html\`<!doctype html>\` });\n`);
    const err = await build({ siteDir: site, outDir: join(await tmp(), "o") }).then(() => undefined, (e: Error) => e);
    assert.ok(err);
    assert.match(err.message, /page route \/page\.json must have a \.html output path/);
  });
  test("render errors, missing doctype and broken links are aggregated", async () => {
    const site = await tmpSite();
    await mkdir(join(site, "routes"), { recursive: true });
    const fw = 'import { html, page } from "@yuweb/framework";\n';
    await writeFile(join(site, "routes/index.ts"), `${fw}export default page({ render: () => html\`<p>no doctype</p>\` });\n`);
    await writeFile(join(site, "routes/boom.ts"), `${fw}export default page({ render: () => { throw new Error("boom"); } });\n`);
    await writeFile(join(site, "routes/links.ts"), `${fw}export default page({ render: (c) => html\`<!doctype html><a href="\${c.href("/nope/")}">x</a><a href="\${c.href("/also-nope.css")}">y</a>\` });\n`);
    const err = await build({ siteDir: site, outDir: join(await tmp(), "o") }).then(() => undefined, (e: Error) => e);
    assert.ok(err);
    assert.match(err.message, /route \/ \(routes\/index\.ts\): page must render a complete document/);
    assert.match(err.message, /route \/boom\/ .*render failed: boom/);
    assert.match(err.message, /route \/links\/: broken link to \/nope\//);
    assert.match(err.message, /route \/links\/: broken link to \/also-nope\.css/);
  });
  test("a generated file colliding with an authored file fails", async () => {
    const site = await tmpSite();
    await mkdir(join(site, "routes"), { recursive: true });
    await mkdir(join(site, "static"), { recursive: true });
    await writeFile(join(site, "routes/index.ts"), 'import { html, page } from "@yuweb/framework";\nexport default page({ render: () => html`<!doctype html><p>g</p>` });\n');
    await writeFile(join(site, "static/index.html"), "<!doctype html><p>authored</p>");
    await assert.rejects(build({ siteDir: site, outDir: join(await tmp(), "o") }), /generated file collides with authored file "index\.html"/);
  });
});

describe("build: browser modules", () => {
  test("module assets appear only on the opting page; unused modules are not emitted", async () => {
    const out = join(await tmp(), "out");
    const result = await build({ siteDir: fx("with-module"), outDir: out });
    assert.deepEqual(result.manifest.map((m) => m.path), [
      "assets/modules/hello.css", "assets/modules/hello.js", "assets/modules/lib/lazy.js", "assets/modules/lib/util.js",
      "index.html", "plain/index.html",
    ]);
    assert.deepEqual(result.pages.map((p) => [p.route, p.modules]), [["/", ["hello"]], ["/plain/", []]]);
    const index = await readFile(join(out, "index.html"), "utf8");
    assert.ok(index.includes('<link rel="stylesheet" href="assets/modules/hello.css">'));
    assert.ok(index.includes('<link rel="modulepreload" href="assets/modules/lib/util.js">'));
    assert.ok(index.includes('<script type="module" src="assets/modules/hello.js"></script>'));
    assert.ok(!index.includes("lazy.js"), "dynamic deps are never preloaded");
    const plain = await readFile(join(out, "plain/index.html"), "utf8");
    assert.ok(!/<script|modulepreload|assets\/modules|stylesheet/.test(plain));
  });
  test("a page that opts in but does not render ctx.assets fails", async () => {
    const site = await tmpSite();
    await cp(fx("with-module"), site, { recursive: true });
    await writeFile(join(site, "routes/index.ts"), 'import { html, page } from "@yuweb/framework";\nexport default page({ modules: ["hello"], render: () => html`<!doctype html><p>x</p>` });\n');
    await assert.rejects(build({ siteDir: site, outDir: join(await tmp(), "o") }), /does not render ctx\.assets/);
  });
  test("an unknown module name fails", async () => {
    const site = await tmpSite();
    await cp(fx("with-module"), site, { recursive: true });
    await writeFile(join(site, "routes/plain.ts"), 'import { html, page } from "@yuweb/framework";\nexport default page({ modules: ["ghost"], render: (c) => html`<!doctype html>${c.assets}` });\n');
    await assert.rejects(build({ siteDir: site, outDir: join(await tmp(), "o") }), /unknown module "ghost"/);
  });
  test("removing the opt-in leaves no trace of the module (removal test)", async () => {
    const site = await tmpSite();
    await cp(fx("with-module"), site, { recursive: true });
    await writeFile(join(site, "routes/index.ts"), 'import { html, page } from "@yuweb/framework";\nexport default page({ render: (c) => html`<!doctype html><p>x</p><a href="${c.href("/plain/")}">p</a>` });\n');
    const result = await build({ siteDir: site, outDir: join(await tmp(), "o") });
    assert.deepEqual(result.manifest.map((m) => m.path), ["index.html", "plain/index.html"]);
  });
});
