// node tests/tools/check-commits.ts --range <from>..<to>            every non-merge commit in a range (CI)
// node tests/tools/check-commits.ts --message-file <path> [--allow-autosquash]   one message (commit-msg hook)
// node tests/tools/check-commits.ts --message <text>                one message, e.g. a PR title
// Exit 0 when every message passes, 1 when any fails, 2 on usage or git errors.
import { readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { lintCommitMessage, stripGitComments, TYPES } from "./conventional-commits.ts";

const HELP = `Commit messages follow Conventional Commits 1.0.0:

  type(scope)!: description      scope and ! are optional; one space after ":"

  optional body after one blank line

  optional footers, e.g. "BREAKING CHANGE: ..." or "Refs: #12"

Types: ${TYPES.join(", ")}. Header at most 100 characters.
Example: "fix(routes): reject routes without a trailing slash"`;

function usage(message: string): never {
  console.error(`${message}\n\nUsage: --range <from>..<to> | --message-file <path> [--allow-autosquash] | --message <text>`);
  process.exit(2);
}

function report(label: string, problems: readonly string[]): boolean {
  if (problems.length === 0) return true;
  console.error(`✘ ${label}`);
  for (const p of problems) console.error(`    - ${p}`);
  return false;
}

type Commit = Readonly<{ sha: string; parents: number; message: string }>;

function commitsIn(range: string): readonly Commit[] {
  let out: string;
  try {
    // Oldest first, so failures read in the order they were written. No shell: the range is one argument.
    out = execFileSync("git", ["log", "--reverse", "--format=%H%x1f%P%x1f%B%x1e", range, "--"], {
      encoding: "utf8", maxBuffer: 64 * 1024 * 1024,
    });
  } catch (e) {
    console.error(`git log ${range} failed: ${(e as Error).message}`);
    process.exit(2);
  }
  return out.split("\x1e").map((r) => r.replace(/^\n/, "")).filter((r) => r !== "").map((r) => {
    const [sha = "", parents = "", message = ""] = r.split("\x1f");
    return { sha, parents: parents.trim() === "" ? 0 : parents.trim().split(" ").length, message };
  });
}

const args = process.argv.slice(2);
const flag = (name: string): string | undefined => {
  const i = args.indexOf(name);
  if (i === -1) return undefined;
  const v = args[i + 1];
  if (v === undefined || v.startsWith("--")) usage(`${name} needs a value`);
  return v;
};

const range = flag("--range");
const file = flag("--message-file");
const text = flag("--message");
if ([range, file, text].filter((v) => v !== undefined).length !== 1) usage("give exactly one of --range, --message-file, --message");

let ok = true;
if (range !== undefined) {
  const commits = commitsIn(range);
  let checked = 0;
  for (const c of commits) {
    if (c.parents > 1) continue; // merge commits are created by git/GitHub, not written
    checked++;
    const header = c.message.split("\n")[0] ?? "";
    ok = report(`${c.sha.slice(0, 7)} ${header}`, lintCommitMessage(c.message)) && ok;
  }
  const skipped = commits.length - checked;
  console.log(`${checked} commit(s) checked in ${range}${skipped > 0 ? `, ${skipped} merge commit(s) skipped` : ""}: ${ok ? "all pass" : "some fail"}`);
} else if (file !== undefined) {
  const message = stripGitComments(readFileSync(file, "utf8"));
  ok = report(message.split("\n")[0] ?? "(empty)", lintCommitMessage(message, { allowAutosquash: args.includes("--allow-autosquash") }));
} else if (text !== undefined) {
  ok = report(text, lintCommitMessage(text));
}
if (!ok) console.error(`\n${HELP}`);
process.exit(ok ? 0 : 1);
