# 0007 — Browser modules are type-stripped, not bundled

Status: Adopted · Record: p.8, p.11

**Problem.** Batteries are written in strict TypeScript but browsers run
JavaScript. The record asks for modern JS modules, only on pages that opt in,
with the full dependency tree accounted for and no compiler at runtime.

**Decision.** Each reachable module is passed through Node's
`stripTypeScriptTypes` (erasable syntax only, so output equals the source minus
types) and emitted as its own ES module. Static imports become
`<link rel="modulepreload">` on the opting page; dynamic-import targets are
emitted but not preloaded (deferred bytes, reported separately). Unreached
modules are not emitted.

**Risks.** `stripTypeScriptTypes` is marked experimental in Node 22. Output is
not minified (whitespace replaces types). If either becomes a problem, swap in
`tsc` emit for `modules/` only — the contract (`compileModules`) stays the same.

**Owner.** `packages/framework/src/modules.ts`.
**Cost.** *Measured* per page in `reports/sizes.md` (fixture contact page only).
**Condition for removal.** Last opt-in removed → nothing emitted (verified by
`tests/tools/removal.ts`).
