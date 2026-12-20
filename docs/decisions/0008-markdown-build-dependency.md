# 0008 — `marked` for writing, build-time only, personal site only

Status: Adopted · Record: p.3 ("dependencies should follow that feature")

**Problem.** Posts are prose; writing them as HTML by hand is error-prone.

**Decision.** `sites/personal` depends on `marked` (pinned) and inserts its
output through `trusted()`, because posts are written by the site owner. The
framework itself has no dependencies. Nothing from `marked` reaches visitors.

**Owner.** `sites/personal/lib/data.ts`.
**Condition for removal.** Posts move to hand-written HTML, or Markdown from
anyone other than the owner is accepted (then it must be sanitised instead of
trusted).
