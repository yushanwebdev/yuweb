import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtemp, readFile, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, describe, test } from "node:test";
import { fileURLToPath } from "node:url";

const cli = fileURLToPath(new URL("../src/cli.ts", import.meta.url));
const fixtures = fileURLToPath(new URL("./fixtures/", import.meta.url));
const dirs: string[] = [];
const tmp = async (): Promise<string> => {
  const d = await mkdtemp(join(tmpdir(), "yuweb-cli-"));
  dirs.push(d);
  return d;
};
after(async () => { for (const d of dirs) await rm(d, { recursive: true, force: true }); });

const run = (...args: string[]) => spawnSync(process.execPath, [cli, ...args], { encoding: "utf8" });

describe("cli", () => {
  test("build exits 0 and writes output and manifest", async () => {
    const out = join(await tmp(), "out");
    const manifest = join(await tmp(), "m.json");
    const r = run("build", join(fixtures, "basic"), "--out", out, "--manifest", manifest);
    assert.equal(r.status, 0, r.stderr);
    assert.match(r.stdout, /built 9 file\(s\), 5 page\(s\)/);
    assert.ok((await readdir(out)).includes("index.html"));
    assert.equal(JSON.parse(await readFile(manifest, "utf8")).length, 9);
    assert.equal(r.stderr, "");
  });
  test("bad usage exits 2", () => {
    for (const args of [[], ["frobnicate"], ["build", "a", "b"], ["build", "--nope"], ["build", "--out"], ["serve", "--port", "x"], ["serve", "--port", "70000"], ["build", "--port", "1"], ["serve", "--out", "x"]]) {
      const r = run(...args);
      assert.equal(r.status, 2, `${args.join(" ")} -> ${r.status}: ${r.stderr}`);
      assert.match(r.stderr, /usage:/);
    }
  });
  test("a broken fixture exits 1 with the aggregated message on stderr and no stack", async () => {
    const out = join(await tmp(), "out");
    const r = run("build", join(fixtures, "broken-link"), "--out", out);
    assert.equal(r.status, 1);
    assert.match(r.stderr, /build failed, 1 problem\(s\):\n {2}- route \/: broken link to \/missing-target\//);
    assert.ok(!/\n\s+at /.test(r.stderr));
    await assert.rejects(readdir(out), /ENOENT/);
  });
  test("--debug prints the stack", () => {
    const r = run("build", join(fixtures, "broken-link"), "--debug", "--out", join(tmpdir(), "yuweb-never-written"));
    assert.equal(r.status, 1);
    assert.match(r.stderr, /\n\s+at /);
  });
  test("--help exits 0", () => {
    const r = run("--help");
    assert.equal(r.status, 0);
    assert.match(r.stdout, /usage:/);
  });
  test("a missing site directory exits 1", () => {
    const r = run("build", join(tmpdir(), "yuweb-does-not-exist"));
    assert.equal(r.status, 1);
    assert.match(r.stderr, /site directory not found/);
  });
});
