# 0013 — Signals, router, hydration, stores, server code: not built

Status: Declined for now · Record: p.2 (deferred), p.11, p.12, p.14, p.16 stages 4–5

The record defers client state, routing, caching, hydration, a virtual DOM,
automatic effects, a plugin API, a generic store and server infrastructure
until a concrete feature demonstrates the need. Neither site has such a
feature. The failure cases on R p.14 (React #22361, SvelteKit #4339, …) become
regression tests when stage 4 or 5 work introduces the matching risk; none
applies to static output.

**Trigger to reopen.** A feature on R p.11's table: independent views sharing a
value (`signal`), expensive derived values (`computed`), repeated
external-sync cleanup (`effect`/`scope`), reorderable editable rows (`keyed`),
recurring loading/persistence/off-thread work.
