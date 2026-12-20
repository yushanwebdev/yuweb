import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { spawnSync } from "node:child_process";
import { join } from "node:path";
import * as fc from "fast-check";
import { lintBranchName, MAX_BRANCH_LENGTH } from "./branch-names.ts";
import { branchesFromPrePush } from "./check-branch.ts";
import { TYPES } from "./conventional-commits.ts";

const ok = (n: string): void => assert.deepEqual(lintBranchName(n), [], n);
const bad = (n: string, re: RegExp): void => {
  const p = lintBranchName(n);
  assert.ok(p.some((x) => re.test(x)), `${JSON.stringify(n)} -> ${JSON.stringify(p)}`);
};

describe("valid names", () => {
  test("type/description, issue numbers, every type", () => {
    ok("feat/contact-form");
    ok("fix/12-dark-mode-contrast");
    ok("docs/readme");
    for (const t of TYPES) ok(`${t}/x`);
  });
  test("exemptions", () => {
    ok("main");
    ok("claude/inspiring-keller-4bsf60");
    ok("claude/conventional-commits-1766200000123");
    ok("dependabot/npm_and_yarn/typescript-7.2.0");
    ok("dependabot/github_actions/actions/checkout-5");
    ok("gh-readonly-queue/main/pr-1-d2bf309bab89c687dd8b79bf811feac0c0b26b67");
  });
  test("length limit is inclusive", () => ok(`feat/${"a".repeat(MAX_BRANCH_LENGTH - 5)}`));
});

describe("invalid names", () => {
  test("missing or unknown prefix", () => {
    bad("contact-form", /must start with/);
    bad("feature/contact-form", /not one of/);
    bad("Feat/contact-form", /must be lowercase/);
    bad("master", /must start with/);
    bad("develop", /must start with/);
    bad("", /empty/);
  });
  test("description shape", () => {
    bad("feat/", /description must follow/);
    bad("feat/Contact-Form", /lowercase/);
    bad("feat/contact_form", /lowercase/);
    bad("feat/contact.form", /lowercase/);
    bad("feat/contact--form", /double/);
    bad("feat/-contact", /leading/);
    bad("feat/contact-", /trailing/);
    bad("feat/ui/contact", /only one "\/"/);
    bad("claude/Some_Topic", /lowercase/);
  });
  test("length", () => bad(`feat/${"a".repeat(MAX_BRANCH_LENGTH - 4)}`, /limit is 60/));
  test("exempt prefixes still need a valid ref", () => {
    bad("dependabot/a..b", /not a valid git branch name/);
    bad("dependabot/a.lock", /not a valid git branch name/);
    bad("dependabot/x/", /not a valid git branch name/);
    bad("dependabot/", /must start with|not one of/);
    bad("mainline", /must start with/);
  });
});

describe("properties", () => {
  test("every generated well-formed name passes", () => {
    fc.assert(fc.property(fc.constantFrom(...TYPES, "claude"), fc.array(fc.stringMatching(/^[a-z0-9]{1,6}$/), { minLength: 1, maxLength: 5 }),
      (type, words) => {
        const name = `${type}/${words.join("-")}`;
        if (name.length <= MAX_BRANCH_LENGTH) assert.deepEqual(lintBranchName(name), [], name);
      }));
  });
  test("deterministic and total: never throws, same answer twice", () => {
    fc.assert(fc.property(fc.string({ maxLength: 120 }), (s) => assert.deepEqual(lintBranchName(s), lintBranchName(s))));
  });
  test("any name with an uppercase letter, space or underscore outside exempt prefixes fails", () => {
    fc.assert(fc.property(fc.constantFrom(...TYPES), fc.stringMatching(/^[a-z]{1,8}[A-Z _][a-z]{1,8}$/),
      (type, desc) => assert.notDeepEqual(lintBranchName(`${type}/${desc}`), [])));
  });
});

describe("pre-push input", () => {
  test("pushes and updates are checked; deletions and tags are not", () => {
    const sha = "a".repeat(40);
    const zero = "0".repeat(40);
    const stdin = [
      `refs/heads/feat/x ${sha} refs/heads/feat/x ${zero}`,
      `refs/heads/local-name ${sha} refs/heads/Bad_Name ${sha}`,
      `(delete) ${zero} refs/heads/old-branch ${sha}`,
      `refs/tags/v1 ${sha} refs/tags/v1 ${zero}`,
      "",
    ].join("\n");
    assert.deepEqual(branchesFromPrePush(stdin), ["feat/x", "Bad_Name"]);
  });

  test("CLI: exit codes and the hook path", () => {
    const script = join(import.meta.dirname, "check-branch.ts");
    const run = (args: readonly string[], input = "") => spawnSync(process.execPath, [script, ...args], { input, encoding: "utf8" });
    assert.equal(run(["--name", "feat/ok"]).status, 0);
    const r = run(["--name", "My Branch"]);
    assert.equal(r.status, 1);
    assert.match(r.stderr, /git branch -m/);
    const sha = "b".repeat(40);
    assert.equal(run(["--pre-push"], `refs/heads/x ${sha} refs/heads/fix/ok ${"0".repeat(40)}\n`).status, 0);
    assert.equal(run(["--pre-push"], `refs/heads/x ${sha} refs/heads/wip ${"0".repeat(40)}\n`).status, 1);
    assert.equal(run(["--pre-push"], "").status, 0);
    assert.equal(run([]).status, 2);
    assert.equal(run(["--name"]).status, 2);
  });
});
