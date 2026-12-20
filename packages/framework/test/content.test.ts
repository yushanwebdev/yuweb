import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, describe, test } from "node:test";
import { listFiles, loadJson, parseFrontMatter, readText } from "../src/content.ts";
import { number, object, string } from "../src/schema.ts";

const dirs: string[] = [];
const tmp = async (): Promise<string> => {
  const d = await mkdtemp(join(tmpdir(), "yuweb-content-"));
  dirs.push(d);
  return d;
};
after(async () => { for (const d of dirs) await rm(d, { recursive: true, force: true }); });

describe("listFiles", () => {
  test("sorted POSIX paths, skips dotfiles, honours extension and recursion", async () => {
    const d = await tmp();
    await mkdir(join(d, "sub/deep"), { recursive: true });
    await mkdir(join(d, ".hidden"));
    for (const f of ["b.md", "a.md", "Z.md", "c.txt", ".dot.md", "sub/x.md", "sub/deep/y.md", ".hidden/z.md"]) {
      await writeFile(join(d, f), "x");
    }
    assert.deepEqual(await listFiles(d), ["Z.md", "a.md", "b.md", "c.txt"]);
    assert.deepEqual(await listFiles(d, { extension: ".md" }), ["Z.md", "a.md", "b.md"]);
    assert.deepEqual(await listFiles(d, { extension: "md", recursive: true }), ["Z.md", "a.md", "b.md", "sub/deep/y.md", "sub/x.md"]);
  });
  test("a missing directory rejects", async () => {
    await assert.rejects(listFiles(join(await tmp(), "nope")), /ENOENT/);
  });
});

describe("readText", () => {
  test("strips BOM and normalizes CRLF", async () => {
    const d = await tmp();
    await writeFile(join(d, "a.txt"), "\uFEFFone\r\ntwo\r\n");
    assert.equal(await readText(join(d, "a.txt")), "one\ntwo\n");
  });
});

describe("parseFrontMatter", () => {
  test("parses keys, trims, strips one pair of quotes", () => {
    const r = parseFrontMatter('---\ntitle: "Hello: world"\ndate:   2024-01-02  \nempty:\nq: ""a""\n---\n# Body\n', "post.md");
    assert.deepEqual({ ...r.data }, { title: "Hello: world", date: "2024-01-02", empty: "", q: '"a"' });
    assert.equal(r.body, "# Body\n");
  });
  test("no front matter", () => {
    const r = parseFrontMatter("# Just body\n---\nnot: front\n---\n");
    assert.deepEqual({ ...r.data }, {});
    assert.equal(r.body, "# Just body\n---\nnot: front\n---\n");
  });
  test("handles CRLF and BOM", () => {
    const r = parseFrontMatter("\uFEFF---\r\ntitle: A\r\n---\r\nbody\r\nmore");
    assert.deepEqual({ ...r.data }, { title: "A" });
    assert.equal(r.body, "body\nmore");
  });
  test("duplicate keys, malformed lines and a missing close throw naming the source", () => {
    assert.throws(() => parseFrontMatter("---\na: 1\na: 2\n---\n", "x.md"), /x\.md: front matter: duplicate key "a"/);
    assert.throws(() => parseFrontMatter("---\nnot a pair\n---\n", "x.md"), /x\.md: front matter: malformed line 2/);
    assert.throws(() => parseFrontMatter("---\n1bad: x\n---\n", "x.md"), /malformed/);
    assert.throws(() => parseFrontMatter("---\na: 1\nbody\n", "x.md"), /x\.md: front matter: missing closing/);
    assert.throws(() => parseFrontMatter("---\na: 1\n"), /^Error: front matter: missing closing/);
  });
  test("an empty front matter block and quote edge cases", () => {
    assert.deepEqual({ ...parseFrontMatter("---\n---\nx").data }, {});
    assert.deepEqual({ ...parseFrontMatter('---\na: "\n---\n').data }, { a: '"' });
    assert.deepEqual({ ...parseFrontMatter("---\na: 'single'\n---\n").data }, { a: "'single'" });
  });
});

describe("loadJson", () => {
  test("validates and prefixes errors with the file path", async () => {
    const d = await tmp();
    const good = join(d, "good.json");
    const bad = join(d, "bad.json");
    const broken = join(d, "broken.json");
    await writeFile(good, '\uFEFF{"a":"x","n":1}');
    await writeFile(bad, '{"a":1,"n":1}');
    await writeFile(broken, "{nope");
    const v = object({ a: string(), n: number() });
    assert.deepEqual({ ...(await loadJson(good, v)) }, { a: "x", n: 1 });
    await assert.rejects(loadJson(bad, v), (e: Error) => e.message.startsWith(`${bad}: a: expected a string`));
    await assert.rejects(loadJson(broken, v), (e: Error) => e.message.startsWith(`${broken}: invalid JSON`));
  });
});
