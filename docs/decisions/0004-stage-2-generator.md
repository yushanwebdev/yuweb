# 0004 — Stage 2 (generate repeated content) is triggered

Status: Adopted, to be re-checked with real content · Record: p.2 (conditional), p.7, p.16 stage 2

**Trigger in the record.** "When multiple routes need the same records, try file
generation."

**Evaluation (placeholder content, as agreed).** Each project appears on up to
three routes (home if featured, `/projects/`, `/projects/<slug>/`); each post on
three plus the feed (home, `/writing/`, `/writing/<slug>/`, `feed.xml`). Hand
maintenance would mean editing the same record in 3–4 files. The trigger is met.

**Smallest addition.** The emitter contract from R p.7 (`FileRecord` →
validated, collision-checked, atomic write) plus route definitions that return
`Html`. Hand-written files in `static/` pass through byte for byte.

**Owner.** `packages/framework`.
**Cost.** Build-time only; zero bytes to visitors (*measured*, see report).
**Condition for removal.** If the real content has few enough projects/posts
that they appear in one place each, delete `routes/` and keep `static/`; the
framework accepts a static-only site with no config.
