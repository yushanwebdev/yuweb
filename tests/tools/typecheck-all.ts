// Runs every `typecheck:*` script in the root package.json, in name order.
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { root } from "./lib.ts";

const pkg = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8")) as { scripts: Record<string, string> };
const names = Object.keys(pkg.scripts).filter((n) => n.startsWith("typecheck:")).sort();
let bad = 0;
for (const n of names) {
  console.log(`> npm run ${n}`);
  if (spawnSync("npm", ["run", "--silent", n], { cwd: root, stdio: "inherit" }).status !== 0) bad++;
}
if (names.length === 0) { console.error("no typecheck:* scripts found"); process.exit(1); }
process.exit(bad ? 1 : 0);
