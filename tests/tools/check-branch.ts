// node tests/tools/check-branch.ts --name <branch>      one name (CI)
// node tests/tools/check-branch.ts --pre-push           read git's pre-push lines from stdin (hook)
// node tests/tools/check-branch.ts --current            the checked-out branch (before pushing)
// Exit 0 when every name passes, 1 when any fails, 2 on usage errors.
import { readFileSync, realpathSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { GENERATED_PREFIXES, lintBranchName, MAX_BRANCH_LENGTH, PREFIXES } from "./branch-names.ts";

const HELP = `Branch names look like <type>/<description>, for example:

  feat/contact-form    fix/12-dark-mode-contrast    docs/readme-setup

Prefixes: ${PREFIXES.join(", ")}. Description: lowercase words joined by "-".
At most ${MAX_BRANCH_LENGTH} characters. Exempt: main, ${GENERATED_PREFIXES.map((p) => `${p}…`).join(", ")}.
Rename a local branch with: git branch -m <new-name>`;

const ZERO = /^0+$/;

/** Branch names a push would create or update. git sends "<local ref> <local oid> <remote ref> <remote oid>". */
export function branchesFromPrePush(stdin: string): readonly string[] {
  const names: string[] = [];
  for (const line of stdin.split("\n")) {
    const [, localOid = "", remoteRef = ""] = line.trim().split(/\s+/);
    if (remoteRef === "" || ZERO.test(localOid)) continue; // empty line or branch deletion
    if (remoteRef.startsWith("refs/heads/")) names.push(remoteRef.slice("refs/heads/".length));
  }
  return names;
}

function main(args: readonly string[]): number {
  let names: readonly string[];
  if (args[0] === "--name" && args.length === 2) names = [args[1] ?? ""];
  else if (args[0] === "--pre-push" && args.length === 1) names = branchesFromPrePush(readFileSync(0, "utf8"));
  else if (args[0] === "--current" && args.length === 1) {
    const current = execFileSync("git", ["branch", "--show-current"], { encoding: "utf8" }).trim();
    if (current === "") { console.log("detached HEAD: no branch to check"); return 0; }
    names = [current];
  } else {
    console.error("Usage: --name <branch> | --pre-push | --current");
    return 2;
  }
  let ok = true;
  for (const name of names) {
    const problems = lintBranchName(name);
    if (problems.length === 0) { console.log(`✓ ${name}`); continue; }
    ok = false;
    console.error(`✘ ${name}`);
    for (const p of problems) console.error(`    - ${p}`);
  }
  if (!ok) console.error(`\n${HELP}`);
  return ok ? 0 : 1;
}

// Run only as a script, so tests can import branchesFromPrePush.
const invoked = process.argv[1] === undefined ? "" : realpathSync(process.argv[1]);
if (invoked === realpathSync(fileURLToPath(import.meta.url))) process.exit(main(process.argv.slice(2)));
