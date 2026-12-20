# 0002 — Contact ships as a mailto link; the form only when a handler exists

Status: Adopted · Record: p.4, p.13, p.16 (stage 1, "If form delivery is required…")

**Problem.** A static file cannot deliver a message (R p.4). No host or mail
provider has been chosen, so a form posting to `/contact/` would return an error
to every visitor of a static host.

**Platform solution tried.** A visible `mailto:` link, which needs no server.

**Smallest addition.** The form markup and server-side validation are pure
functions in `sites/personal/lib/contact.ts` (`validateContact`,
`contactPage`). The form is rendered only when the build has
`CONTACT_ACTION=<endpoint>`. The test server uses the same functions to prove
the behaviour (native constraint validation, one POST, 422 with field-linked
errors, 303 to the confirmation page, refresh does not resubmit).

**Owner.** `sites/personal/lib/contact.ts`, `routes/contact/`.
**Cost.** Zero bytes in the default build (no form).
**Condition to change.** A host/provider is chosen: deploy a handler that calls
`validateContact` + `contactPage`, set `CONTACT_ACTION`, add abuse protection,
and verify real delivery and the failure page against production (R p.16
stage 1). Placeholder address `you@example.com` must be replaced at deploy time.
