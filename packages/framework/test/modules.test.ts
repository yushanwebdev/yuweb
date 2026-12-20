import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { after, describe, test } from "node:test";
import { compileModules } from "../src/modules.ts";

const dirs: string[] = [];
async function modulesDir(files: Readonly<Record<string, string>>): Promise<string> {
  const d = await mkdtemp(join(tmpdir(), "yuweb-mod-"));
  dirs.push(d);
  for (const [name, text] of Object.entries(files)) {
    await mkdir(dirname(join(d, name)), { recursive: true });
    await writeFile(join(d, name), text);
  }
  return d;
}
after(async () => { for (const d of dirs) await rm(d, { recursive: true, force: true }); });

const paths = (g: Awaited<ReturnType<typeof compileModules>>): string[] => g.files.map((f) => f.path);

describe("compileModules", () => {
  test("static deps are preloaded transitively; dynamic deps are emitted but not preloaded", async () => {
    const d = await modulesDir({
      "app.ts": 'import { a } from "./lib/a.js";\nexport const x: number = a;\nexport const load = () => import("./lib/lazy.js");\n',
      "app.css": "body{color:red}\n",
      "lib/a.ts": 'import { b } from "./b.js";\nexport const a: number = b + 1;\n',
      "lib/b.ts": 'export { c } from "../lib/c.js";\nexport const b: number = 1;\n',
      "lib/c.ts": "export const c: string = 'c';\n",
      "lib/lazy.ts": 'import { d } from "./deep.js";\nexport const l: number = d;\n',
      "lib/deep.ts": "export const d: number = 2;\n",
      "lib/unused.ts": "export const u = 1;\n",
      "other.ts": "export const o = 1;\n",
      "other.css": "x{}\n",
    });
    const g = await compileModules(d, ["app"]);
    assert.deepEqual(paths(g), [
      "assets/modules/app.css", "assets/modules/app.js", "assets/modules/lib/a.js", "assets/modules/lib/b.js",
      "assets/modules/lib/c.js", "assets/modules/lib/deep.js", "assets/modules/lib/lazy.js",
    ]);
    const info = g.pages.get("app");
    assert.deepEqual(info, {
      script: "/assets/modules/app.js",
      preloads: ["/assets/modules/lib/a.js", "/assets/modules/lib/b.js", "/assets/modules/lib/c.js"],
      styles: ["/assets/modules/app.css"],
    });
    const app = g.files.find((f) => f.path === "assets/modules/app.js");
    assert.ok(typeof app?.contents === "string" && !app.contents.includes(": number"));
    assert.deepEqual(g.files.find((f) => f.path === "assets/modules/app.css")?.contents, new TextEncoder().encode("body{color:red}\n"));
  });
  test("unused modules and other entries' css are not emitted; no entries emits nothing", async () => {
    const d = await modulesDir({ "a.ts": "export const a = 1;\n", "b.ts": "export const b = 1;\n", "b.css": "b{}\n" });
    assert.deepEqual(paths(await compileModules(d, ["a"])), ["assets/modules/a.js"]);
    assert.deepEqual(paths(await compileModules(d, [])), []);
    assert.deepEqual(paths(await compileModules(d, ["b", "a", "b"])), ["assets/modules/a.js", "assets/modules/b.css", "assets/modules/b.js"]);
  });
  test("a module that is both static (via one path) and dynamic (via another) is preloaded", async () => {
    const d = await modulesDir({
      "e.ts": 'import "./s.js";\nexport const f = () => import("./shared.js");\n',
      "s.ts": 'import { v } from "./shared.js";\nexport const w = v;\n',
      "shared.ts": "export const v = 1;\n",
    });
    const g = await compileModules(d, ["e"]);
    assert.deepEqual(g.pages.get("e")?.preloads, ["/assets/modules/s.js", "/assets/modules/shared.js"]);
  });
  test("import cycles terminate", async () => {
    const d = await modulesDir({
      "e.ts": 'import "./x.js";\n', "x.ts": 'import "./y.js";\nexport const x = 1;\n', "y.ts": 'import "./x.js";\nexport const y = 1;\n',
    });
    const g = await compileModules(d, ["e"]);
    assert.deepEqual(g.pages.get("e")?.preloads, ["/assets/modules/x.js", "/assets/modules/y.js"]);
  });
  test("comments mentioning imports are ignored", async () => {
    const d = await modulesDir({ "e.ts": '// import "bare-thing"\n/* import("./nope.js") */\nexport const s = "// import x from \\"y\\"";\n' });
    assert.deepEqual(paths(await compileModules(d, ["e"])), ["assets/modules/e.js"]);
  });
  const rejected: readonly (readonly [string, string, RegExp])[] = [
    ["bare specifier", 'import { x } from "lodash";\n', /bare specifiers/],
    ["bare side-effect import", 'import "polyfill";\n', /relative/],
    ["relative .ts specifier", 'import { x } from "./other.ts";\n', /must end in \.js/],
    ["extensionless specifier", 'import { x } from "./other";\n', /must end in \.js/],
    ["escaping the directory", 'import { x } from "../outside.js";\n', /escapes the modules directory/],
    ["escaping via a subdirectory", 'import { x } from "./lib/../../outside.js";\n', /escapes/],
    ["missing target", 'import { x } from "./missing.js";\n', /does not match an existing missing\.ts/],
    ["non-literal dynamic import", "export const f = (n: string) => import(n);\n", /string literal/],
    ["template dynamic import", "export const f = (n: string) => import(`./${n}.js`);\n", /string literal/],
    ["absolute specifier", 'import { x } from "/abs.js";\n', /relative/],
    ["URL specifier", 'export * from "https://x.test/a.js";\n', /relative/],
    ["dynamic bare specifier", 'export const f = () => import("lodash");\n', /relative/],
  ];
  for (const [name, source, re] of rejected) {
    test(`rejects ${name}`, async () => {
      const d = await modulesDir({ "e.ts": source, "other.ts": "export const x = 1;\n" });
      await assert.rejects(compileModules(d, ["e"]), re);
    });
  }
  test("unknown entry names throw and all problems are aggregated", async () => {
    const d = await modulesDir({ "e.ts": 'import "lodash";\n' });
    await assert.rejects(compileModules(d, ["nope", "e", "../x"]), (err: Error) =>
      /unknown module "nope"/.test(err.message) && /unknown module "\.\.\/x"/.test(err.message) && /bare specifiers/.test(err.message));
  });
  test("non-erasable TypeScript is rejected", async () => {
    const d = await modulesDir({ "e.ts": "export enum E { A }\n" });
    await assert.rejects(compileModules(d, ["e"]), /module e\.ts/);
  });
  test("the type-stripping ExperimentalWarning is suppressed (fresh process)", async () => {
    const d = await modulesDir({ "e.ts": "export const a: number = 1;\n" });
    const src = new URL("../src/modules.ts", import.meta.url).href;
    const r = spawnSync(process.execPath, [
      "--input-type=module", "-e",
      `import { compileModules } from ${JSON.stringify(src)}; await compileModules(${JSON.stringify(d)}, ["e"]); process.emitWarning("kept", "CustomWarning");`,
    ], { encoding: "utf8" });
    assert.equal(r.status, 0, r.stderr);
    assert.ok(!r.stderr.includes("ExperimentalWarning"), r.stderr);
    assert.ok(r.stderr.includes("CustomWarning"), r.stderr);
  });
});

// Regression (PR review): a regex literal ending in "//" was read as a line
// comment and hid the import after it on the same line.
import { maskComments, scanDependencies } from "../src/modules.ts";

describe("dependency scanning: regex literals vs comments vs division", () => {
  const specs = (src: string): readonly string[] => {
    const problems: string[] = [];
    const deps = scanDependencies(src, problems, "t");
    assert.deepEqual(problems, []);
    return deps.map((d) => d.specifier);
  };
  test("a regex ending in // does not hide a following import", () => {
    assert.deepEqual(specs("const re = /https?:\\/\\//; import './dep.js';"), ["./dep.js"]);
  });
  test("regexes in other positions are masked, including / inside a class", () => {
    assert.deepEqual(specs("f(/a\\/\\//g, 1); import './a.js';"), ["./a.js"]);
    assert.deepEqual(specs("const c = [/[/]/, /x/]; import './b.js';"), ["./b.js"]);
    assert.deepEqual(specs("function g() { return /import '.\\/no.js'/.test(s); }"), []);
    assert.deepEqual(specs("if (typeof /x/ === 'object') {} import './c.js';"), ["./c.js"]);
  });
  test("division is not mistaken for a regex", () => {
    assert.deepEqual(specs("const x = a / b / c; import './d.js';"), ["./d.js"]);
    assert.deepEqual(specs("const y = (a + 1) / 2; // import './no.js'\nimport './e.js';"), ["./e.js"]);
    assert.deepEqual(specs("const z = arr[0] / 2 /* import './no.js' */; import './f.js';"), ["./f.js"]);
  });
  test("comments still hide imports; strings are kept", () => {
    assert.deepEqual(specs("// import './no.js'\n/* import './no2.js' */ import './g.js';"), ["./g.js"]);
    // Same length, newlines kept: offsets in the masked text match the source.
    assert.equal(maskComments("a /* x\ny */ b"), `a${" ".repeat(5)}\n${" ".repeat(5)}b`);
  });
  test("compileModules emits the dependency that the regex used to hide", async () => {
    const dir = await mkdtemp(join(tmpdir(), "mods-regex-"));
    try {
      await writeFile(join(dir, "entry.ts"), "const re: RegExp = /https?:\\/\\//; import './dep.js'; void re;\n");
      await writeFile(join(dir, "dep.ts"), "export const x: number = 1;\n");
      const g = await compileModules(dir, ["entry"]);
      assert.deepEqual(g.files.map((f) => f.path).sort(), ["assets/modules/dep.js", "assets/modules/entry.js"]);
      assert.deepEqual(g.pages.get("entry")?.preloads, ["/assets/modules/dep.js"]);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});
