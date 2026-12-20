import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import crypto from "node:crypto";

export const root = path.resolve(import.meta.dirname, "../..");
export const reportsDir = path.join(root, "reports");

export function walk(dir: string): string[] {
  const out: string[] = [];
  const rec = (d: string, rel: string): void => {
    for (const e of fs.readdirSync(d, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : 1))) {
      const r = rel ? `${rel}/${e.name}` : e.name;
      if (e.isDirectory()) rec(path.join(d, e.name), r);
      else out.push(r);
    }
  };
  rec(dir, "");
  return out;
}

export function writeReport(name: string, text: string): string {
  fs.mkdirSync(reportsDir, { recursive: true });
  const p = path.join(reportsDir, name);
  fs.writeFileSync(p, text);
  return p;
}

export function sha256(b: Uint8Array | string): string {
  return crypto.createHash("sha256").update(b).digest("hex");
}

/** Build a site with the CLI. Throws with the CLI's output on failure. */
export function build(siteDir: string, outDir: string, manifest: string, env: Record<string, string> = {}): void {
  const cleanEnv: NodeJS.ProcessEnv = { ...process.env };
  delete cleanEnv["SITE_ORIGIN"];
  delete cleanEnv["CONTACT_ACTION"];
  const r = spawnSync(
    process.execPath,
    [path.join(root, "packages/framework/src/cli.ts"), "build", siteDir, "--out", outDir, "--manifest", manifest],
    { cwd: root, env: { ...cleanEnv, ...env }, encoding: "utf8" },
  );
  if (r.status !== 0) throw new Error(`build of ${siteDir} failed (exit ${r.status}):\n${r.stdout}${r.stderr}`);
}

export function copySite(src: string, dest: string): void {
  fs.rmSync(dest, { recursive: true, force: true });
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.cpSync(src, dest, {
    recursive: true,
    filter: (s) => {
      const b = path.basename(s);
      return b !== "node_modules" && b !== "dist";
    },
  });
}

export function fail(msg: string): never {
  console.error(`FAIL: ${msg}`);
  process.exit(1);
}
