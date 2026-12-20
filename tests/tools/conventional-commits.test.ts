import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import * as fc from "fast-check";
import { lintCommitMessage, MAX_HEADER_LENGTH, stripGitComments, TYPES } from "./conventional-commits.ts";

const ok = (m: string): void => assert.deepEqual(lintCommitMessage(m), [], m);
const bad = (m: string, re: RegExp): void => {
  const p = lintCommitMessage(m);
  assert.ok(p.some((x) => re.test(x)), `${JSON.stringify(m)} -> ${JSON.stringify(p)}`);
};

describe("valid messages (examples from the spec)", () => {
  test("headers", () => {
    ok("feat: allow provided config object to extend other configs");
    ok("feat!: send an email to the customer when a product is shipped");
    ok("feat(api)!: send an email to the customer when a product is shipped");
    ok("docs: correct spelling of CHANGELOG");
    ok("feat(lang): add Polish language");
    ok("fix(routes/emit): reject paths outside the output directory");
    for (const t of TYPES) ok(`${t}: something`);
  });
  test("body and footers, including our attribution trailers", () => {
    ok("fix: prevent racing of requests\n\nIntroduce a request id.\n\nReviewed-by: Z\nRefs: #123");
    ok("feat: x\n\nBREAKING CHANGE: `extends` key in config file is now used for extending other config files");
    ok("feat: x\n\nBREAKING-CHANGE: y");
    ok("ci: x\n\nCo-Authored-By: Claude <noreply@anthropic.com>\nClaude-Session: https://claude.ai/code/session_x");
    ok("revert: let us never again speak of the noodle incident\n\nRefs: 676104e, a215868");
  });
  test("trailing newlines and CRLF are normalised", () => {
    ok("fix: x\n\n");
    ok("fix: x\r\n\r\nbody\r\n");
  });
});

describe("invalid messages", () => {
  test("not conventional at all", () => {
    bad("Add framework, personal site and fixture site", /header must look like/);
    bad("Fix cross-engine CI failures", /header must look like/);
    bad("", /empty/);
    bad("\n\nbody only", /empty/);
  });
  test("type", () => {
    bad("Feat: x", /must be lowercase/);
    bad("feature: x", /not one of/);
    bad("wip: x", /not one of/);
  });
  test("scope", () => {
    bad("fix(): x", /scope "" must be/);
    bad("fix(API): x", /scope "API" must be/);
    bad("fix(a b): x", /scope "a b" must be/);
  });
  test("separator and description", () => {
    bad("fix:x", /one space/);
    bad("fix:  x", /one space/);
    bad("fix: ", /description is empty/);
    bad("fix x", /header must look like/);
  });
  test("header length", () => {
    ok(`fix: ${"a".repeat(MAX_HEADER_LENGTH - 5)}`);
    bad(`fix: ${"a".repeat(MAX_HEADER_LENGTH - 4)}`, /limit is 100/);
  });
  test("blank line after header", () => bad("fix: x\nbody", /blank line/));
  test("breaking-change spelling", () => {
    bad("feat: x\n\nbreaking change: y", /BREAKING CHANGE/);
    bad("feat: x\n\nBreaking-Change: y", /BREAKING CHANGE/);
    bad("feat: x\n\nBREAKING CHANGE:y", /BREAKING CHANGE/);
  });
  test("autosquash commits pass only when allowed", () => {
    bad("fixup! fix: x", /must be squashed/);
    assert.deepEqual(lintCommitMessage("fixup! fix: x", { allowAutosquash: true }), []);
    assert.deepEqual(lintCommitMessage("squash! anything", { allowAutosquash: true }), []);
  });
});

describe("properties", () => {
  const word = fc.stringMatching(/^[a-z][a-z0-9-]{0,10}$/);
  test("every well-formed header passes", () => {
    fc.assert(fc.property(fc.constantFrom(...TYPES), fc.option(word, { nil: undefined }), fc.boolean(),
      fc.stringMatching(/^[A-Za-z0-9][A-Za-z0-9 ,.()'-]{0,60}[A-Za-z0-9.)]$/), (type, scope, bang, desc) => {
        const header = `${type}${scope === undefined ? "" : `(${scope})`}${bang ? "!" : ""}: ${desc}`;
        assert.deepEqual(lintCommitMessage(header), [], header);
      }));
  });
  test("deterministic: same input, same output; never throws", () => {
    fc.assert(fc.property(fc.string({ maxLength: 300 }), (s) => {
      assert.deepEqual(lintCommitMessage(s), lintCommitMessage(s));
    }));
  });
});

describe("stripGitComments", () => {
  test("drops comment lines and the verbose diff below the scissors line", () => {
    const raw = "feat: x\n\nbody\n# Please enter the commit message\n# ------------------------ >8 ------------------------\ndiff --git a b\n";
    assert.equal(stripGitComments(raw), "feat: x\n\nbody");
  });
});

describe("check-commits CLI against a real git repository", () => {
  const script = join(import.meta.dirname, "check-commits.ts");
  const run = (cwd: string, ...args: string[]) => spawnSync(process.execPath, [script, ...args], { cwd, encoding: "utf8" });

  test("range: flags bad commits, skips merges; message-file honours comments and autosquash", () => {
    const dir = mkdtempSync(join(tmpdir(), "cc-"));
    try {
      const git = (...a: string[]): string => execFileSync("git", a, {
        cwd: dir, encoding: "utf8",
        env: { ...process.env, GIT_AUTHOR_NAME: "t", GIT_AUTHOR_EMAIL: "t@t", GIT_COMMITTER_NAME: "t", GIT_COMMITTER_EMAIL: "t@t", GIT_CONFIG_GLOBAL: "/dev/null" },
      }).trim();
      git("init", "-q", "-b", "main");
      git("commit", "-q", "--allow-empty", "-m", "chore: root");
      const base = git("rev-parse", "HEAD");
      git("checkout", "-q", "-b", "topic");
      git("commit", "-q", "--allow-empty", "-m", "feat: good one");
      git("checkout", "-q", "main");
      git("commit", "-q", "--allow-empty", "-m", "fix: on main");
      git("merge", "-q", "--no-ff", "topic", "-m", "Merge branch 'topic'");

      const good = run(dir, "--range", `${base}..HEAD`);
      assert.equal(good.status, 0, good.stderr);
      assert.match(good.stdout, /2 commit\(s\) checked.*1 merge commit\(s\) skipped: all pass/);

      git("commit", "-q", "--allow-empty", "-m", "Update stuff");
      const badRun = run(dir, "--range", `${base}..HEAD`);
      assert.equal(badRun.status, 1);
      assert.match(badRun.stderr, /✘ [0-9a-f]{7} Update stuff/);
      assert.match(badRun.stderr, /Types: feat, fix/);

      const msg = join(dir, "MSG");
      writeFileSync(msg, "fixup! feat: good one\n# comment\n");
      assert.equal(run(dir, "--message-file", msg, "--allow-autosquash").status, 0);
      assert.equal(run(dir, "--message-file", msg).status, 1);
      writeFileSync(msg, "# only a comment\ndocs: fine\n");
      assert.equal(run(dir, "--message-file", msg).status, 0);

      assert.equal(run(dir, "--message", "feat: a PR title").status, 0);
      assert.equal(run(dir, "--message", "A PR title").status, 1);
      assert.equal(run(dir, "--range", "no-such-ref..HEAD").status, 2);
      assert.equal(run(dir).status, 2);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
