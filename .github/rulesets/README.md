# Repository rulesets

`main.json` is the ruleset for the `main` branch, kept here so changes to it
are reviewed like code. It mirrors the live ruleset (id 30031225). GitHub does not read this folder; apply it by hand:

**Settings → Rules → Rulesets → New ruleset → Import a ruleset**, choose
`main.json`, review, **Create**. After editing the file, delete the old ruleset
and import again (or edit it in the UI to match).

What it does:

| Rule | Effect |
|---|---|
| Target `refs/heads/main` | Applies to `main` only (named explicitly; the default branch may differ) |
| `deletion` | `main` cannot be deleted |
| `non_fast_forward` | No force-pushes to `main` |
| `required_status_checks` | `commits` and `branch` (from GitHub Actions, app 15368) must pass before a change lands on `main` |
| `pull_request` | Changes reach `main` only through a pull request; 0 approvals required; squash merge only, so each change lands as one commit whose message defaults to the PR title (which the `commits` check lints) |
| `pull_request`: `require_extra_approval_for_unattributed_changes` | Set as GitHub exported it from the UI |
| Bypass: Repository admin, *for pull requests only* | An admin can merge a PR past failing checks by explicitly choosing to bypass; direct pushes still need the checks |

Not included: GitHub's "Restrict branch names" and "Restrict commit metadata"
rules, which are documented for Enterprise Cloud only. Branch names and commit
messages are enforced by the CI checks above instead
(`docs/decisions/0014-conventional-commits.md`, `0015-branch-names.md`).

To also block merges when tests fail, add
`{ "context": "verify", "integration_id": 15368 }` to `required_status_checks`.
