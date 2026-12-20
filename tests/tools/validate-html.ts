// node tests/tools/validate-html.ts <outDir>...
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { root, walk, writeReport } from "./lib.ts";
import { PORTS, url } from "../support/ports.ts";

const dirs = process.argv.slice(2);
if (dirs.length === 0) { console.error("usage: validate-html.ts <outDir>..."); process.exit(2); }

type Msg = { type: string; subType?: string; message: string; url?: string; firstLine?: number; lastLine?: number; extract?: string };
const jar = path.join(root, "node_modules/vnu-jar/build/dist/vnu.jar");

function vnu(args: string[], input?: string): Msg[] {
  const r = spawnSync("java", ["-jar", jar, "--errors-only", "--format", "json", ...args], { encoding: "utf8", input, maxBuffer: 256 * 1024 * 1024 });
  const text = (r.stderr || "") + (r.stdout || "");
  const start = text.indexOf("{");
  if (start < 0) {
    if (r.status === 0) return [];
    throw new Error(`vnu produced no JSON (exit ${r.status}): ${text}`);
  }
  return (JSON.parse(text.slice(start)) as { messages: Msg[] }).messages;
}

const report: string[] = ["# HTML validation (Nu Html Checker, errors only)", ""];
let errors = 0;
const files: string[] = [];
for (const d of dirs) {
  const abs = path.resolve(d);
  for (const f of walk(abs)) if (f.endsWith(".html")) files.push(path.join(abs, f));
}
if (files.length === 0) { console.error("no .html files found"); process.exit(1); }
const msgs = vnu(files);
for (const m of msgs.filter((x) => x.type === "error")) {
  errors++;
  const line = `${path.relative(root, (m.url ?? "").replace(/^file:/, ""))}:${m.firstLine ?? "?"}: ${m.message}${m.extract ? `\n      ${m.extract.replace(/\n/g, "⏎")}` : ""}`;
  console.error("ERROR " + line);
  report.push("- " + line);
}
report.push("", `${files.length} files checked, ${errors} error(s).`);

// 422 page from the live test server (skipped if it is not running)
try {
  const form = await fetch(url(PORTS.form, "/contact/"), { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: "name=A&email=a%40b.co", signal: AbortSignal.timeout(2000) });
  const body = await form.text();
  const tmp = path.join(root, "reports", "contact-422.html");
  writeReport("contact-422.html", body);
  const m422 = vnu([tmp]).filter((x) => x.type === "error");
  console.log(`422 page (status ${form.status}): ${m422.length} error(s)`);
  if (form.status !== 422) { errors++; console.error(`ERROR 422 page: status was ${form.status}`); }
  for (const m of m422) { errors++; console.error(`ERROR 422 page:${m.firstLine}: ${m.message}`); report.push(`- 422 page:${m.firstLine}: ${m.message}`); }
  report.push(`422 page: ${m422.length} error(s)`);
} catch {
  console.log("422 page: skipped (test server on :4302 not running; start with `node tests/support/server.ts`)");
  report.push("422 page: skipped (server not running)");
}
writeReport("html-validation.md", report.join("\n") + "\n");
console.log(`${files.length} files, ${errors} error(s)`);
if (errors) process.exit(1);
console.log("validate-html: PASS");
