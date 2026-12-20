# 0005 — A tagged `html` template instead of an `el()` helper

Status: Adopted · Record: p.2, p.7 (el() is optional; escaping rules)

**Problem.** Generated markup must escape text and quoted attributes by
context, validate URL schemes and attribute names, and reject inline event
attributes, executable URLs and untrusted raw markup (R p.7).

**Considered.** `el(tag, attrs, children)` (the record's candidate). It makes
authors write markup as nested calls, which is further from "ordinary
documents" than HTML itself.

**Decision.** `html\`…\`` parses each call site's static parts once and knows
whether each interpolation is in text, a quoted attribute, or a tag; anything
ambiguous throws. The record's `el()` rules are kept where they apply:
`0` preserved, nullish omitted, booleans by presence, ARIA strings kept
(`aria-expanded="false"`). Void-element children do not arise with templates.
`trusted()` is the single named escape hatch for owner-authored markup.

**Owner.** `packages/framework/src/html.ts`.
**Cost.** Build-time only.
**Revisit when.** Templates prove error-prone in practice.
