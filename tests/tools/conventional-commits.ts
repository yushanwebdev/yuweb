// Conventional Commits 1.0.0 checker (https://www.conventionalcommits.org/en/v1.0.0/).
// Pure functions only: the same message always gives the same problems.
//
// Rules (each produces one problem line):
//  1. The header is `type(scope)!: description`; scope and `!` are optional,
//     and exactly one space follows the colon (spec items 1, 4, 5).
//  2. `type` is lowercase and one of TYPES (the spec allows any noun; the list
//     makes the check deterministic and the changelog predictable).
//  3. `scope` is a lowercase noun: [a-z0-9][a-z0-9._/-]* (spec item 4).
//  4. The header is at most 100 characters. (Trailing whitespace is not a rule:
//     git's default cleanup strips it before the message is stored.)
//  5. A blank line separates the header from the body (spec item 6).
//  6. A breaking-change footer is spelled `BREAKING CHANGE:` or
//     `BREAKING-CHANGE:` in upper case (spec items 12, 15, 16).
// Merge commits are exempt (checked by parent count, not by message text).
// `fixup!`/`squash!`/`amend!` headers are accepted only with allowAutosquash
// (local hook), never in CI, so they cannot reach a shared branch.

export const TYPES: readonly string[] = [
  "feat", "fix", "docs", "style", "refactor", "perf", "test", "build", "ci", "chore", "revert",
];
export const MAX_HEADER_LENGTH = 100;

export type LintOptions = Readonly<{ allowAutosquash?: boolean }>;

const HEADER = /^(?<type>[^\s():!]+)(?:\((?<scope>[^()]*)\))?(?<bang>!)?:(?<space> ?)(?<desc>.*)$/;
const SCOPE = /^[a-z0-9][a-z0-9._/-]*$/;
const AUTOSQUASH = /^(fixup|squash|amend)! /;
const BREAKING = /^breaking[ -]change\s*:/i;

/** What git would store: drop `#` comment lines and everything below the scissors line. */
export function stripGitComments(raw: string): string {
  const lines = raw.replace(/\r\n?/g, "\n").split("\n");
  const kept: string[] = [];
  for (const line of lines) {
    if (/^# -+ >8 -+$/.test(line)) break;
    if (!line.startsWith("#")) kept.push(line);
  }
  return kept.join("\n");
}

export function lintCommitMessage(message: string, options: LintOptions = {}): readonly string[] {
  const lines = message.replace(/\r\n?/g, "\n").replace(/\s+$/, "").split("\n");
  const header = lines[0] ?? "";
  if (header.trim() === "") return ["message is empty"];
  if (AUTOSQUASH.test(header)) {
    return options.allowAutosquash === true ? [] : [`"${header.split(" ")[0]}" commits must be squashed before they are pushed`];
  }

  const problems: string[] = [];
  const m = HEADER.exec(header);
  const g = m?.groups;
  if (g === undefined) {
    problems.push('header must look like "type(scope)!: description" (scope and ! are optional)');
  } else {
    const type = g["type"] ?? "";
    if (!TYPES.includes(type)) {
      problems.push(TYPES.includes(type.toLowerCase())
        ? `type "${type}" must be lowercase`
        : `type "${type}" is not one of: ${TYPES.join(", ")}`);
    }
    const scope = g["scope"];
    if (scope !== undefined && !SCOPE.test(scope)) {
      problems.push(`scope "${scope}" must be lowercase letters, digits, ".", "_", "/" or "-" and not empty`);
    }
    if ((g["desc"] ?? "").trim() === "") problems.push("description is empty");
    else if (g["space"] !== " " || /^\s/.test(g["desc"] ?? "")) problems.push('exactly one space must follow ":"');
  }
  if (header.length > MAX_HEADER_LENGTH) {
    problems.push(`header is ${header.length} characters; the limit is ${MAX_HEADER_LENGTH}`);
  }
  if (lines.length > 1 && (lines[1] ?? "") !== "") problems.push("a blank line must separate the header from the body");
  for (const line of lines.slice(1)) {
    if (BREAKING.test(line) && !/^BREAKING[ -]CHANGE: /.test(line)) {
      problems.push(`write "${line.split(":")[0]}" as "BREAKING CHANGE: <description>" (upper case, one space after ":")`);
    }
  }
  return problems;
}
