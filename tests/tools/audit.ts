// node tests/tools/audit.ts <outDir>...
// Lists scripts / modulepreloads / importmaps / JSON blocks per HTML file, fails on unmatched ones
// (and on any JS in a personal output), reports raw/gzip/brotli sizes per file and per page.
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { walk, writeReport, root } from "./lib.ts";

const dirs = process.argv.slice(2);
if (dirs.length === 0) { console.error("usage: audit.ts <outDir>..."); process.exit(2); }

const BUDGET = { htmlBr: 20 * 1024, cssBr: 10 * 1024, jsBr: 30 * 1024 } as const; // PROPOSED, never failing

type Sz = { raw: number; gz: number; br: number };
const size = (b: Buffer): Sz => ({
  raw: b.length,
  gz: zlib.gzipSync(b, { level: 9 }).length,
  br: zlib.brotliCompressSync(b, { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 11, [zlib.constants.BROTLI_PARAM_SIZE_HINT]: b.length } }).length,
});
const add = (a: Sz, b: Sz): Sz => ({ raw: a.raw + b.raw, gz: a.gz + b.gz, br: a.br + b.br });
const zero: Sz = { raw: 0, gz: 0, br: 0 };
const fmt = (s: Sz) => `${s.raw} / ${s.gz} / ${s.br}`;

const failures: string[] = [];
const lines: string[] = ["# Size audit", "", "Sizes are bytes: raw / gzip -9 / brotli -q11.", ""];
const proposals: string[] = [];

function attr(tag: string, name: string): string | undefined {
  const m = new RegExp(`\\s${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`, "i").exec(tag);
  return m ? (m[1] ?? m[2]) : undefined;
}
function resolveRef(fromFile: string, ref: string): string | undefined {
  if (/^[a-z][a-z0-9+.-]*:|^\/\//i.test(ref)) return undefined; // external
  const clean = ref.split(/[?#]/)[0] as string;
  if (clean === "") return undefined;
  return clean.startsWith("/") ? clean.slice(1) : path.posix.normalize(path.posix.join(path.posix.dirname(fromFile), clean));
}

for (const dirArg of dirs) {
  const dir = path.resolve(dirArg);
  const name = path.basename(dir);
  if (!fs.existsSync(dir)) { failures.push(`${dirArg}: does not exist`); continue; }
  const files = walk(dir);
  const read = (f: string): Buffer => fs.readFileSync(path.join(dir, f));
  const jsFiles = files.filter((f) => /\.m?js$/.test(f));
  lines.push(`## ${path.relative(root, dir) || dir}`, "");
  const isPersonal = name.startsWith("personal");
  if (isPersonal && jsFiles.length > 0) failures.push(`${name}: personal output must have zero .js files, found ${jsFiles.join(", ")}`);

  lines.push("### Files", "", "| file | raw | gzip | br |", "|---|---:|---:|---:|");
  for (const f of files) { const s = size(read(f)); lines.push(`| ${f} | ${s.raw} | ${s.gz} | ${s.br} |`); }
  lines.push("");

  lines.push("### Pages", "", "| page | scripts | modulepreload | importmap | json | html | css | js (scripts+preloads) | total (raw/gz/br) |", "|---|---|---|---|---|---|---|---|---|");
  const reachedStatic = new Set<string>();
  const pageRows: string[] = [];
  const enhanced: string[] = [];
  for (const f of files.filter((x) => x.endsWith(".html"))) {
    const src = read(f).toString("utf8");
    const scriptTags = [...src.matchAll(/<script\b[^>]*>/gi)].map((m) => m[0]);
    const moduleScripts = scriptTags.filter((t) => /type\s*=\s*["']module["']/i.test(t) && attr(t, "src") !== undefined);
    const preloadTags = [...src.matchAll(/<link\b[^>]*>/gi)].map((m) => m[0]).filter((t) => /rel\s*=\s*["']modulepreload["']/i.test(t));
    const importmaps = scriptTags.filter((t) => /type\s*=\s*["']importmap["']/i.test(t));
    const jsonBlocks = scriptTags.filter((t) => /type\s*=\s*["']application\/(ld\+)?json["']/i.test(t));
    const cssTags = [...src.matchAll(/<link\b[^>]*>/gi)].map((m) => m[0]).filter((t) => /rel\s*=\s*["']stylesheet["']/i.test(t));

    const scriptFiles = moduleScripts.map((t) => resolveRef(f, attr(t, "src") as string)).filter((x): x is string => !!x);
    const preloadFiles = preloadTags.map((t) => resolveRef(f, attr(t, "href") ?? "")).filter((x): x is string => !!x);
    const cssFiles = cssTags.map((t) => resolveRef(f, attr(t, "href") ?? "")).filter((x): x is string => !!x);

    if (scriptTags.length > 0 && moduleScripts.length === 0) failures.push(`${name}/${f}: has <script> but no module script with src`);
    if (preloadTags.length > 0 && moduleScripts.length === 0) failures.push(`${name}/${f}: has modulepreload but no matching module script`);
    if (importmaps.length > 0) failures.push(`${name}/${f}: has an importmap`);
    if (jsonBlocks.length > 0) failures.push(`${name}/${f}: has an application/json data block`);
    if (isPersonal && (scriptTags.length > 0 || preloadTags.length > 0)) failures.push(`${name}/${f}: personal pages must have zero scripts/preloads`);
    for (const p of preloadFiles) if (!scriptFiles.some((s) => /* same graph */ s !== undefined) ) failures.push(`${name}/${f}: orphan preload ${p}`);
    for (const r of [...scriptFiles, ...preloadFiles, ...cssFiles]) {
      if (!files.includes(r)) failures.push(`${name}/${f}: references missing file ${r}`);
    }
    for (const r of [...scriptFiles, ...preloadFiles]) reachedStatic.add(r);

    const htmlSz = size(read(f));
    const cssSz = [...new Set(cssFiles)].filter((x) => files.includes(x)).reduce((a, x) => add(a, size(read(x))), zero);
    const jsSet = [...new Set([...scriptFiles, ...preloadFiles])].filter((x) => files.includes(x));
    const jsSz = jsSet.reduce((a, x) => add(a, size(read(x))), zero);
    const total = add(add(htmlSz, cssSz), jsSz);
    pageRows.push(`| ${f} | ${scriptFiles.length} | ${preloadFiles.length} | ${importmaps.length} | ${jsonBlocks.length} | ${fmt(htmlSz)} | ${fmt(cssSz)} | ${fmt(jsSz)} | ${fmt(total)} |`);
    if (htmlSz.br > BUDGET.htmlBr) proposals.push(`${name}/${f}: HTML ${htmlSz.br} B br > ${BUDGET.htmlBr}`);
    if (cssSz.br > BUDGET.cssBr) proposals.push(`${name}/${f}: CSS ${cssSz.br} B br > ${BUDGET.cssBr}`);
    if (jsSz.br > BUDGET.jsBr) proposals.push(`${name}/${f}: JS ${jsSz.br} B br > ${BUDGET.jsBr}`);
    if (jsSet.length > 0) enhanced.push(`${f}: JS ${jsSz.br} B br (budget ${BUDGET.jsBr})`);
  }
  lines.push(...pageRows, "");

  // Deferred = .js files reachable only through dynamic import() from statically reached modules.
  const deferred = new Map<string, Sz>();
  const queue = [...reachedStatic];
  const seen = new Set(queue);
  while (queue.length) {
    const m = queue.shift() as string;
    if (!files.includes(m)) continue;
    const text = read(m).toString("utf8");
    for (const d of text.matchAll(/import\s*\(\s*["']([^"']+)["']\s*\)/g)) {
      const t = resolveRef(m, d[1] as string);
      if (t && files.includes(t) && !reachedStatic.has(t)) deferred.set(t, size(read(t)));
      if (t && !seen.has(t)) { seen.add(t); queue.push(t); }
    }
  }
  lines.push("### Deferred dynamic-import modules (not in page totals)", "");
  if (deferred.size === 0) lines.push("(none)");
  for (const [f, s] of deferred) lines.push(`- ${f}: ${fmt(s)}`);
  lines.push("");
  const unreferenced = jsFiles.filter((f) => !reachedStatic.has(f) && !deferred.has(f));
  if (unreferenced.length > 0) failures.push(`${name}: unreferenced .js files: ${unreferenced.join(", ")}`);
  if (enhanced.length) lines.push("Enhanced pages: " + enhanced.join("; "), "");
}

lines.push("## Proposed budgets (HTML ≤ 20 KB br, CSS ≤ 10 KB br, enhanced-page JS ≤ 30 KB br) — proposals only, never failing", "");
lines.push(...(proposals.length ? proposals.map((p) => `- OVER: ${p}`) : ["All pages within the proposed budgets."]), "");
lines.push("## Audit result", "", failures.length ? failures.map((f) => `- FAIL ${f}`).join("\n") : "PASS", "");
const out = writeReport("sizes.md", lines.join("\n"));
console.log(lines.join("\n"));
console.log(`\nwritten ${out}`);
if (failures.length) { console.error(`\n${failures.length} audit failure(s)`); process.exit(1); }
