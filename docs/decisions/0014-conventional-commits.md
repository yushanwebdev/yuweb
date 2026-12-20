# 0014 — Every commit follows Conventional Commits 1.0.0

Status: Adopted · Requested by the owner

**Problem.** Commit history should be machine-readable (changelogs, release
notes, `feat`/`fix`/breaking-change detection) and consistent.

**Decision.** A pure, dependency-free checker
(`tests/tools/conventional-commits.ts`) with a fixed rule list: header
`type(scope)!: description`; type one of `feat fix docs style refactor perf test
build ci chore revert`; lowercase scope; header ≤ 100 characters; blank line
before the body; `BREAKING CHANGE:` in upper case. Merge commits are exempt (by
parent count). `fixup!`/`squash!` commits pass the local hook but fail CI.

**Enforced in two places.**
1. `.githooks/commit-msg`, installed by `npm install`/`npm ci` via the
   `prepare` script (`core.hooksPath`). Fast feedback; can be skipped with
   `--no-verify`.
2. CI job `commits` checks every commit in the pull request (or push) range and
   the pull request title (the squash-merge subject). Cannot be skipped. Make it
   a required status check in the branch protection for `main` so a failing
   message blocks the merge.

**Why not commitlint.** It would add a dependency tree for ~80 lines of rules;
the checker is unit- and property-tested (`npm run test:tools`) and runs
without `npm ci`.

**Existing history.** The branch's earlier commits were reworded to conform.
The root commit on `main` (`Scaffold monorepo…`) predates the rule and is
outside every checked range.
