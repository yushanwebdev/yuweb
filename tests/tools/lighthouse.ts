// node tests/tools/lighthouse.ts — lab baseline for the personal site. Never fails on scores.
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { root, writeReport } from "./lib.ts";

const chrome = process.env["CHROME_PATH"] ?? "/opt/pw-browsers/chromium-1243/chrome-linux64/chrome";
const RUNS = 5;
const lhDir = path.join(root, ".lighthouseci");
fs.rmSync(lhDir, { recursive: true, force: true });

// One representative page per route type. lhci's autodiscovery stops at 5 URLs
// and picks them arbitrarily, so the list is explicit (lhci swaps in its own
// host and port for these when --staticDistDir is used).
const out = path.join(root, ".out/personal");
const firstDir = (sub: string): string => {
  const dirs = fs.readdirSync(path.join(out, sub), { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name).sort();
  if (dirs[0] === undefined) throw new Error(`no pages under ${sub}/`);
  return dirs[0];
};
const pages = ["/", "/projects/", `/projects/${firstDir("projects")}/`, "/writing/", `/writing/${firstDir("writing")}/`, "/cv/", "/contact/"];

const lhci = path.join(root, "node_modules/.bin/lhci");
const r = spawnSync(lhci, [
  "collect", "--staticDistDir=.out/personal", `--numberOfRuns=${RUNS}`,
  ...pages.map((p) => `--url=http://localhost${p}`),
  `--chromePath=${chrome}`, "--settings.chromeFlags=--headless=new --no-sandbox",
], { cwd: root, stdio: "inherit" });
if (r.status !== 0) { console.error(`lhci collect failed (exit ${r.status})`); process.exit(1); }

type Lhr = { finalUrl: string; categories: { performance: { score: number | null } }; audits: Record<string, { numericValue?: number }> };
const lhrs = fs.readdirSync(lhDir).filter((f) => /^lhr-.*\.json$/.test(f)).map((f) => JSON.parse(fs.readFileSync(path.join(lhDir, f), "utf8")) as Lhr);
if (lhrs.length === 0) { console.error("no lhr-*.json produced"); process.exit(1); }

const median = (xs: number[]): number => {
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? (s[m] as number) : ((s[m - 1] as number) + (s[m] as number)) / 2;
};
const byUrl = new Map<string, Lhr[]>();
for (const l of lhrs) {
  const u = new URL(l.finalUrl);
  const key = u.pathname + u.search;
  byUrl.set(key, [...(byUrl.get(key) ?? []), l]);
}
const num = (l: Lhr, id: string): number => l.audits[id]?.numericValue ?? NaN;
const rows = [...byUrl.entries()].sort(([a], [b]) => (a < b ? -1 : 1)).map(([u, ls]) => {
  const perf = median(ls.map((l) => (l.categories.performance.score ?? 0) * 100));
  return `| ${u} | ${ls.length} | ${perf.toFixed(0)} | ${median(ls.map((l) => num(l, "largest-contentful-paint"))).toFixed(0)} | ${median(ls.map((l) => num(l, "cumulative-layout-shift"))).toFixed(3)} | ${median(ls.map((l) => num(l, "total-blocking-time"))).toFixed(0)} | ${median(ls.map((l) => num(l, "first-contentful-paint"))).toFixed(0)} | ${median(ls.map((l) => num(l, "total-byte-weight"))).toFixed(0)} |`;
});
const md = [
  "# Lighthouse baseline (personal site)", "",
  `Median of ${RUNS} runs per URL (${lhrs.length} reports total), Lighthouse via @lhci/cli, default mobile preset, headless Chrome (\`${chrome}\`).`,
  "These are **lab numbers measured on this machine** against a local static server, not field data; they will vary between machines and runs.", "",
  "| URL | runs | perf score | LCP ms | CLS | TBT ms | FCP ms | total byte weight |",
  "|---|---:|---:|---:|---:|---:|---:|---:|", ...rows, "",
].join("\n");
console.log(md);
console.log("written " + writeReport("lighthouse-baseline.md", md));
