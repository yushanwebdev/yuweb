# 0011 — Dev server does not inject live reload

Status: Adopted · Record: p.3, p.11, p.15 (zero mandatory JavaScript)

Live reload works by injecting a script into every page. That would make the
development output differ from production and violate the no-script rule. `yuweb
dev` rebuilds on change in a child process and keeps serving the last good
output; the author refreshes the browser.

**Revisit when.** Never by default; an opt-in flag that injects only in dev
could be added if refreshing becomes a real cost.
