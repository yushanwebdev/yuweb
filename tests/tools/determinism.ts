// node tests/tools/determinism.ts <siteDir>...
// Build the same site from two different absolute paths and require byte-identical output.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { build, copySite, fail, root, walk, sha256 } from "./lib.ts";

type Entry = { path: string; bytes: number; sha256: string };
const sites = process.argv.slice(2);
if (sites.length === 0) { console.error("usage: determinism.ts <siteDir>..."); process.exit(2); }

const variants: { label: string; env: Record<string, string> }[] = [
  { label: "default", env: {} },
  { label: "origin+form", env: { SITE_ORIGIN: "https://example.com", CONTACT_ACTION: "/contact/" } },
];

let bad = 0;
for (const s of sites) {
  const src = path.resolve(s);
  const name = path.basename(src);
  const a = path.join(root, ".out/det-a", name);
  const b = path.join(root, ".out/det-b/x/y", name);
  fs.rmSync(path.join(root, ".out/det-a"), { recursive: true, force: true });
  fs.rmSync(path.join(root, ".out/det-b"), { recursive: true, force: true });
  copySite(src, a);
  copySite(src, b);
  for (const v of variants) {
    const outA = path.join(a, "dist"), outB = path.join(b, "dist");
    const manA = path.join(root, ".out/det-a", `${name}.manifest.json`);
    const manB = path.join(root, ".out/det-b", `${name}.manifest.json`);
    build(a, outA, manA, v.env);
    build(b, outB, manB, v.env);
    const ma = JSON.parse(fs.readFileSync(manA, "utf8")) as Entry[];
    const mb = JSON.parse(fs.readFileSync(manB, "utf8")) as Entry[];
    const problems: string[] = [];
    if (JSON.stringify(ma) !== JSON.stringify(mb)) {
      const ia = new Map(ma.map((e) => [e.path, e]));
      const ib = new Map(mb.map((e) => [e.path, e]));
      for (const p of new Set([...ia.keys(), ...ib.keys()])) {
        const x = ia.get(p), y = ib.get(p);
        if (!x || !y) problems.push(`only in ${x ? "A" : "B"}: ${p}`);
        else if (x.sha256 !== y.sha256 || x.bytes !== y.bytes) problems.push(`differs: ${p} (${x.bytes}/${x.sha256.slice(0, 8)} vs ${y.bytes}/${y.sha256.slice(0, 8)})`);
      }
      if (problems.length === 0) problems.push("manifests differ in ordering/format");
    }
    // The manifest must also describe the real bytes on disk.
    for (const [dir, m] of [[outA, ma], [outB, mb]] as const) {
      const disk = walk(dir);
      if (JSON.stringify(disk) !== JSON.stringify(m.map((e) => e.path))) problems.push(`manifest paths != files on disk in ${dir}`);
      for (const e of m) if (sha256(fs.readFileSync(path.join(dir, e.path))) !== e.sha256) problems.push(`manifest sha256 wrong for ${e.path}`);
    }
    // No absolute path / home dir in any output byte.
    const needles = [a, b, src, root, os.homedir()].filter((n) => n.length > 1);
    for (const [dir, m] of [[outA, ma], [outB, mb]] as const) {
      for (const e of m) {
        const buf = fs.readFileSync(path.join(dir, e.path));
        for (const n of needles) if (buf.includes(n)) problems.push(`${e.path} contains "${n}"`);
      }
    }
    console.log(`${name} [${v.label}]: ${ma.length} files, ${problems.length === 0 ? "identical, no absolute paths" : "PROBLEMS"}`);
    for (const p of problems) console.error(`  FAIL ${p}`);
    bad += problems.length;
  }
}
if (bad) fail(`${bad} determinism problem(s)`);
console.log("determinism: PASS");
