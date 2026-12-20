// node tests/tools/removal.ts
// Removing one line (`modules: ["copy-email"],`) from the fixture's contact route must remove the
// battery completely and change nothing else.
import fs from "node:fs";
import path from "node:path";
import { build, copySite, fail, root, walk } from "./lib.ts";

const base = path.join(root, ".out/removal");
fs.rmSync(base, { recursive: true, force: true });
const withDir = path.join(base, "with"), withoutDir = path.join(base, "without");
copySite(path.join(root, "sites/fixture"), withDir);
copySite(path.join(root, "sites/fixture"), withoutDir);

const LINE = '    modules: ["copy-email"],';
const routeFiles = walk(path.join(withoutDir, "routes")).filter((f) => /^contact[^/]*\.ts$|^contact\/.*\.ts$/.test(f));
let hits = 0;
for (const f of routeFiles) {
  const p = path.join(withoutDir, "routes", f);
  const src = fs.readFileSync(p, "utf8");
  const lines = src.split("\n");
  const kept = lines.filter((l) => l !== LINE);
  const removed = lines.length - kept.length;
  if (removed > 0) { hits += removed; fs.writeFileSync(p, kept.join("\n")); }
}
if (hits !== 1) fail(`expected to remove the line exactly once from routes/contact*.ts, removed ${hits}`);

const outWith = path.join(base, "out-with"), outWithout = path.join(base, "out-without");
build(withDir, outWith, path.join(base, "with.manifest.json"));
build(withoutDir, outWithout, path.join(base, "without.manifest.json"));

const problems: string[] = [];
const fw = walk(outWith), fwo = walk(outWithout);
const sWith = new Set(fw), sWithout = new Set(fwo);

if (fwo.some((f) => f.startsWith("assets/modules/"))) problems.push("without: has assets/modules/ files");
for (const f of fwo) {
  const t = fs.readFileSync(path.join(outWithout, f)).toString("latin1");
  // The inert hook attribute `data-copy-email` is authored page markup (spec §13: the battery enhances
  // an existing <a data-copy-email>), so it is expected to remain; any other mention is a leak.
  if (/copy-email/.test(t.replace(/data-copy-email/g, ""))) problems.push(`without: ${f} mentions copy-email (other than the data-copy-email hook)`);
  if (/assets\/modules/.test(t)) problems.push(`without: ${f} references assets/modules`);
  if (/modulepreload/.test(t)) problems.push(`without: ${f} mentions modulepreload`);
}
for (const f of fwo) if (!sWith.has(f)) problems.push(`without has ${f} which with lacks`);
for (const f of fwo) {
  if (f === "contact/index.html" || !sWith.has(f)) continue;
  if (!fs.readFileSync(path.join(outWith, f)).equals(fs.readFileSync(path.join(outWithout, f)))) problems.push(`${f} differs between with/without`);
}
const diff = fw.filter((f) => !sWithout.has(f)).sort();
const modFiles = fw.filter((f) => f.startsWith("assets/modules/")).sort();
if (JSON.stringify(diff) !== JSON.stringify(modFiles)) problems.push(`with minus without != assets/modules files:\n   diff=${JSON.stringify(diff)}\n   mods=${JSON.stringify(modFiles)}`);
if (modFiles.length === 0) problems.push("with: no assets/modules files at all (battery not emitted)");

// contact/index.html: strip the three tags from `with` and compare byte for byte.
const withHtml = fs.readFileSync(path.join(outWith, "contact/index.html"), "utf8");
const withoutHtml = fs.readFileSync(path.join(outWithout, "contact/index.html"), "utf8");
const TAGS = [
  /<link\b[^>]*rel="stylesheet"[^>]*copy-email[^>]*>/g,
  /<link\b[^>]*copy-email[^>]*rel="stylesheet"[^>]*>/g,
  /<link\b[^>]*rel="modulepreload"[^>]*>/g,
  /<script\b[^>]*type="module"[^>]*><\/script>/g,
];
let strict = withHtml;
for (const re of TAGS) strict = strict.replace(re, "");
let mode = "tags removed, nothing else touched";
let ok = strict === withoutHtml;
if (!ok) {
  // Whitespace fallback: tags alone on their own line leave an empty line; drop only those lines.
  let lined = withHtml;
  for (const re of TAGS) lined = lined.replace(new RegExp(`^[ \\t]*${re.source}[ \\t]*\\r?\\n`, "gm"), "");
  if (lined === withoutHtml) { ok = true; mode = "tags removed together with the whitespace-only lines they occupied"; }
}
if (!ok) problems.push(`contact/index.html: with-minus-tags != without\n--- with(stripped)\n${strict}\n--- without\n${withoutHtml}`);
if (!/copy-email/.test(withHtml) || !/modulepreload|type="module"/.test(withHtml)) problems.push("with: contact/index.html lacks the battery tags");

if (problems.length) { for (const p of problems) console.error("FAIL " + p); process.exit(1); }
console.log(`removal: PASS (${fw.length} files with, ${fwo.length} without; ${modFiles.length} module files removed; contact/index.html: ${mode})`);
