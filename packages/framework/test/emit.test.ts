import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, posix } from "node:path";
import { after, describe, test } from "node:test";
import * as fc from "fast-check";
import { manifestOf, planEmit, validateOutputPath, writeOutput } from "../src/emit.ts";

const dirs: string[] = [];
const tmp = async (): Promise<string> => {
  const d = await mkdtemp(join(tmpdir(), "yuweb-emit-"));
  dirs.push(d);
  return d;
};
after(async () => { for (const d of dirs) await rm(d, { recursive: true, force: true }); });

const guard = { mustNotContain: [], mustNotBeInside: [] };

describe("validateOutputPath", () => {
  const cases: readonly (readonly [string, string, RegExp])[] = [
    ["empty", "", /empty/],
    ["absolute slash", "/a", /absolute/],
    ["absolute backslash", "\\a", /absolute/],
    ["drive letter", "C:x", /absolute/],
    ["backslash", "a\\b", /backslash/],
    ["NUL", "a\0b", /control/],
    ["control char", "a\u0007b", /control/],
    ["DEL", "a\u007fb", /control/],
    ["empty segment", "a//b", /empty segment/],
    ["dot segment", "a/./b", /"\." segment/],
    ["dotdot segment", "a/../b", /"\.\." segment/],
    ["dotdot first", "../b", /"\.\." segment/],
    ["trailing slash", "a/b/", /trailing slash/],
    ["too long", `${"a/".repeat(600)}b`, /longer than 1024/],
    ["segment too long", "é".repeat(130), /segment longer than 255 bytes/],
  ];
  for (const [name, path, re] of cases) {
    test(`reports ${name}`, () => {
      const problems = validateOutputPath(path);
      assert.ok(problems.some((p) => re.test(p)), `${JSON.stringify(path.slice(0, 20))} -> ${problems.join("; ")}`);
    });
  }
  test("valid paths have no problems", () => {
    for (const p of ["index.html", "a/b/c.txt", "a b/ü.html", ".well-known/x", "ab:c"]) assert.deepEqual(validateOutputPath(p), []);
  });
  test("property: no problems => normalized and stays inside a directory", () => {
    fc.assert(fc.property(fc.string({ unit: "binary" }), (p) => {
      if (validateOutputPath(p).length > 0) return;
      assert.equal(posix.normalize(p), p);
      assert.ok(posix.join("/base", p).startsWith("/base/"));
    }), { numRuns: 3000 });
    fc.assert(fc.property(fc.array(fc.constantFrom("a", "..", ".", "", "b.html", "c\\d"), { minLength: 1, maxLength: 5 }), (segs) => {
      const p = segs.join("/");
      if (validateOutputPath(p).length > 0) return;
      assert.equal(posix.normalize(p), p);
      assert.ok(posix.join("/base", p).startsWith("/base/"));
    }), { numRuns: 3000 });
  });
});

describe("planEmit", () => {
  test("sorts by path (code unit), encodes strings, keeps authored bytes", () => {
    const bytes = new Uint8Array([0, 255, 13, 10]);
    const out = planEmit({
      generated: [{ path: "b.html", contents: "é" }, { path: "B.txt", contents: "x" }],
      authored: [{ path: "a.bin", contents: bytes }],
    });
    assert.deepEqual(out.map((f) => f.path), ["B.txt", "a.bin", "b.html"]);
    assert.deepEqual(out[2]?.contents, new TextEncoder().encode("é"));
    assert.deepEqual(out[1]?.contents, bytes);
  });
  test("aggregates all problems in one error", () => {
    let message = "";
    try {
      planEmit({
        generated: [
          { path: "dup.html", contents: "1" }, { path: "dup.html", contents: "2" },
          { path: "auth.html", contents: "g" }, { path: "Case.html", contents: "c" },
          { path: "file", contents: "f" }, { path: "../evil", contents: "e" },
        ],
        authored: [
          { path: "auth.html", contents: "a" }, { path: "case.html", contents: "c" }, { path: "file/inner.html", contents: "i" },
        ],
      });
    } catch (err) {
      message = (err as Error).message;
    }
    assert.match(message, /duplicate generated path "dup\.html"/);
    assert.match(message, /collides with authored file "auth\.html"/);
    assert.match(message, /differ only by letter case.*Case\.html.*case\.html/);
    assert.match(message, /"file" is a file but "file\/inner\.html"/);
    assert.match(message, /invalid generated path "\.\.\/evil"/);
  });
});

describe("manifestOf", () => {
  test("sorted with correct sha256 and byte counts", () => {
    const m = manifestOf([{ path: "b", contents: "héllo" }, { path: "a", contents: new Uint8Array([1, 2, 3]) }]);
    assert.deepEqual(m.map((e) => e.path), ["a", "b"]);
    assert.equal(m[0]?.bytes, 3);
    assert.equal(m[0]?.sha256, createHash("sha256").update(new Uint8Array([1, 2, 3])).digest("hex"));
    assert.equal(m[1]?.bytes, Buffer.byteLength("héllo"));
    assert.equal(m[1]?.sha256, createHash("sha256").update("héllo").digest("hex"));
  });
});

describe("writeOutput", () => {
  test("writes files, returns the manifest and leaves no temp dirs", async () => {
    const base = await tmp();
    const out = join(base, "out");
    const files = planEmit({ generated: [{ path: "a/b.html", contents: "x" }], authored: [{ path: "c.bin", contents: new Uint8Array([9, 0, 9]) }] });
    const manifest = await writeOutput(out, files, guard);
    assert.deepEqual(manifest, manifestOf(files));
    assert.equal(await readFile(join(out, "a/b.html"), "utf8"), "x");
    assert.deepEqual([...await readFile(join(out, "c.bin"))], [9, 0, 9]);
    assert.deepEqual(await readdir(base), ["out"]);
  });
  test("atomically replaces an existing output directory", async () => {
    const base = await tmp();
    const out = join(base, "out");
    await mkdir(out);
    await writeFile(join(out, "stale.html"), "old");
    await writeOutput(out, [{ path: "new.html", contents: "n" }], guard);
    assert.deepEqual(await readdir(out), ["new.html"]);
    assert.deepEqual(await readdir(base), ["out"]);
  });
  test("refuses the root, the home directory, containing and contained paths", async () => {
    const base = await tmp();
    const site = join(base, "site");
    const f = [{ path: "x.html", contents: "x" }];
    const g = { mustNotContain: [site, join(site, "static")], mustNotBeInside: [join(site, "static")] };
    await assert.rejects(writeOutput("/", f, guard), /file system root/);
    const fakeHome = join(base, "home");
    const savedHome = process.env["HOME"];
    process.env["HOME"] = fakeHome;
    try {
      await assert.rejects(writeOutput(fakeHome, f, guard), /home directory/);
      await assert.rejects(writeOutput(base, f, guard), /home directory/);
    } finally {
      if (savedHome === undefined) delete process.env["HOME"]; else process.env["HOME"] = savedHome;
    }
    await assert.rejects(writeOutput(base, f, g), /refusing/);
    await assert.rejects(writeOutput(site, f, g), /refusing/);
    await assert.rejects(writeOutput(join(site, "static"), f, g), /refusing/);
    await assert.rejects(writeOutput(join(site, "static", "x"), f, g), /refusing/);
    assert.deepEqual(await readdir(base), []);
    await writeOutput(join(site, "dist"), f, g);
    assert.equal(await readFile(join(site, "dist/x.html"), "utf8"), "x");
  });
  test("refuses invalid file paths without touching anything", async () => {
    const base = await tmp();
    await assert.rejects(writeOutput(join(base, "o"), [{ path: "../x", contents: "" }], guard), /invalid paths/);
    assert.deepEqual(await readdir(base), []);
  });
  test("when planEmit fails the old outDir is untouched", async () => {
    const base = await tmp();
    const out = join(base, "out");
    await writeOutput(out, [{ path: "keep.html", contents: "keep" }], guard);
    assert.throws(() => planEmit({ generated: [{ path: "a", contents: "" }, { path: "a", contents: "" }], authored: [] }));
    assert.equal(await readFile(join(out, "keep.html"), "utf8"), "keep");
    assert.deepEqual(await readdir(base), ["out"]);
  });
});

// Regression (PR review): the guard compared spellings, so an output path whose
// parent is a symlink into the site passed it and the build deleted real sources.
import { symlink, stat } from "node:fs/promises";
import { canonicalPath } from "../src/emit.ts";

describe("writeOutput guard follows symlinks", () => {
  const setup = async () => {
    const base = await mkdtemp(join(tmpdir(), "emit-alias-"));
    const site = join(base, "site");
    await mkdir(join(site, "routes"), { recursive: true });
    await writeFile(join(site, "routes", "index.ts"), "export default 1;\n");
    await symlink(site, join(base, "alias"));
    const s = (p: string): string => join(site, p);
    const guard = {
      mustNotContain: [site, s("routes"), s("static"), s("modules"), s("site.config.ts")],
      mustNotBeInside: [s("routes"), s("static"), s("modules")],
    };
    return { base, site, guard };
  };

  test("an alias of a protected directory is refused and the sources survive", async () => {
    const { base, site, guard } = await setup();
    try {
      await assert.rejects(writeOutput(join(base, "alias", "routes"), [{ path: "x.html", contents: "x" }], guard), /really .*site.routes/);
      await assert.rejects(writeOutput(join(base, "alias", "routes", "sub"), [{ path: "x.html", contents: "x" }], guard), /inside/);
      await assert.rejects(writeOutput(join(base, "alias"), [{ path: "x.html", contents: "x" }], guard), /contains/);
      assert.equal((await readFile(join(site, "routes", "index.ts"), "utf8")), "export default 1;\n");
    } finally {
      await rm(base, { recursive: true, force: true });
    }
  });

  test("an output directory that is itself a symlink to sources is refused", async () => {
    const { base, site, guard } = await setup();
    try {
      await symlink(join(site, "routes"), join(base, "dist"));
      await assert.rejects(writeOutput(join(base, "dist"), [{ path: "x.html", contents: "x" }], guard), /routes/);
      assert.ok((await stat(join(site, "routes", "index.ts"))).isFile());
    } finally {
      await rm(base, { recursive: true, force: true });
    }
  });

  test("a legitimate output reached through an alias still works", async () => {
    const { base, site, guard } = await setup();
    try {
      await writeOutput(join(base, "alias", "dist"), [{ path: "x.html", contents: "x" }], guard);
      assert.equal(await readFile(join(site, "dist", "x.html"), "utf8"), "x");
    } finally {
      await rm(base, { recursive: true, force: true });
    }
  });

  test("canonicalPath resolves existing ancestors and keeps the missing tail", async () => {
    const { base, site } = await setup();
    try {
      assert.equal(canonicalPath(join(base, "alias", "not", "yet")), join(await realpathOf(site), "not", "yet"));
    } finally {
      await rm(base, { recursive: true, force: true });
    }
  });
});

async function realpathOf(p: string): Promise<string> {
  const { realpath } = await import("node:fs/promises");
  return realpath(p);
}
