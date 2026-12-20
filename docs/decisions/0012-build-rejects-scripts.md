# 0012 — The build rejects scripts on pages that did not opt in

Status: Adopted · Record: p.8 ("Verify that unenhanced pages contain no scripts, module preloads, hydration data or automatic loaders"), p.15

A generated page with no modules fails the build if it contains `<script`,
`modulepreload`, an import map or a JSON data block. Pages with modules must
include their asset tags. Hand-written files in `static/` are passed through
unchecked and unchanged, because the record makes them first-class and trusted.
The output audit (`tests/tools/audit.ts`) re-checks the same rule on the
written files, independently of the build.
