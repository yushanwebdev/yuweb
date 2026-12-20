# 0009 — SVG placeholder images; raster variants deferred

Status: Deferred · Record: p.5 ("Generating variants such as AVIF or WebP is optional build work")

Placeholder images are small SVGs with explicit `width`/`height`. `srcset`,
`sizes` and AVIF/WebP generation are deferred until real photographs exist,
because the record notes "a portfolio image can dominate even when JavaScript
is zero" (R p.15) and that must be measured on the real images, not guessed.

**Revisit when.** The owner adds real images: then add `srcset`/`sizes`, keep
the first meaningful image eager, re-run Lighthouse and the size audit.
