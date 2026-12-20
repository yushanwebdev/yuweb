# 0010 — TypeScript 7.1.2 instead of the benchmark's 5.9.3

Status: Adopted · Record: p.8, p.10

The record's benchmark compiled with TypeScript 5.9.3. The current stable
release is 7.1.2 (pinned). TypeScript is used only for type checking here: Node
strips types for tools, and `stripTypeScriptTypes` handles browser modules, so
the compiler version does not change emitted JavaScript. The strict settings the
record asks for (strict, erasable syntax, type-only imports) are enforced in
`tsconfig.base.json`, with a separate browser config (`tsconfig.browser.base.json`,
DOM types, no Node types) so a browser module importing `node:fs` fails to compile.

**Revisit when.** A TS 7 regression appears; 5.9.3 is a drop-in fallback for
type checking.
