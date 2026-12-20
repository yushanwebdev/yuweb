// Output planning, validation and atomic writing (spec §5).
import { createHash } from "node:crypto";
import { mkdir, mkdtemp, rename, rm, writeFile } from "node:fs/promises";
import { realpathSync } from "node:fs";
import { homedir } from "node:os";
import { basename, dirname, join, parse, resolve, sep } from "node:path";

export type FileRecord = Readonly<{ path: string; contents: string | Uint8Array }>;
export type ManifestEntry = Readonly<{ path: string; bytes: number; sha256: string }>;

const encoder = new TextEncoder();

function toBytes(contents: string | Uint8Array): Uint8Array {
  return typeof contents === "string" ? encoder.encode(contents) : contents;
}

const byCodeUnit = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

export function validateOutputPath(path: string): readonly string[] {
  const problems: string[] = [];
  if (path === "") return ["path is empty"];
  if (path.startsWith("/") || path.startsWith("\\") || /^[A-Za-z]:/.test(path)) {
    problems.push("path is absolute");
  }
  if (path.includes("\\")) problems.push("path contains a backslash");
  // eslint-disable-next-line no-control-regex
  if (/[\u0000-\u001f\u007f]/.test(path)) problems.push("path contains a NUL or control character");
  if (path.length > 1024) problems.push("path is longer than 1024 characters");
  const trailing = path.endsWith("/");
  if (trailing) problems.push("path has a trailing slash");
  let body = path;
  if (path.startsWith("/")) body = body.slice(1);
  if (trailing && body.endsWith("/")) body = body.slice(0, -1);
  const segments = body.split("/");
  let reportedEmpty = false;
  let reportedLong = false;
  for (const seg of segments) {
    if (seg === "" && !reportedEmpty) { problems.push("path has an empty segment"); reportedEmpty = true; }
    else if ((seg === "." || seg === "..")) problems.push(`path has a "${seg}" segment`);
    else if (!reportedLong && Buffer.byteLength(seg) > 255) { problems.push("path has a segment longer than 255 bytes"); reportedLong = true; }
  }
  return problems;
}

type Origin = "generated" | "authored";

export function planEmit(
  input: Readonly<{ generated: readonly FileRecord[]; authored: readonly FileRecord[] }>,
): readonly FileRecord[] {
  const problems: string[] = [];
  const entries: { origin: Origin; file: FileRecord }[] = [
    ...input.generated.map((file) => ({ origin: "generated" as const, file })),
    ...input.authored.map((file) => ({ origin: "authored" as const, file })),
  ];
  const valid: { origin: Origin; file: FileRecord }[] = [];
  for (const e of entries) {
    const p = validateOutputPath(e.file.path);
    if (p.length > 0) {
      for (const msg of p) problems.push(`invalid ${e.origin} path ${JSON.stringify(e.file.path)}: ${msg}`);
    } else valid.push(e);
  }
  const byPath = new Map<string, Origin[]>();
  for (const e of valid) {
    const list = byPath.get(e.file.path) ?? [];
    list.push(e.origin);
    byPath.set(e.file.path, list);
  }
  const paths = [...byPath.keys()].sort(byCodeUnit);
  for (const p of paths) {
    const origins = byPath.get(p) ?? [];
    const gen = origins.filter((o) => o === "generated").length;
    const auth = origins.length - gen;
    if (gen > 1) problems.push(`duplicate generated path ${JSON.stringify(p)} (${gen} files)`);
    if (auth > 1) problems.push(`duplicate authored path ${JSON.stringify(p)} (${auth} files)`);
    if (gen > 0 && auth > 0) problems.push(`generated file collides with authored file ${JSON.stringify(p)}`);
  }
  const lower = new Map<string, string[]>();
  for (const p of paths) {
    const key = p.toLowerCase();
    lower.set(key, [...(lower.get(key) ?? []), p]);
  }
  for (const group of lower.values()) {
    if (group.length > 1) {
      problems.push(`paths differ only by letter case (collide on case-insensitive file systems): ${group.map((g) => JSON.stringify(g)).join(", ")}`);
    }
  }
  const pathSet = new Set(paths);
  for (const p of paths) {
    const segs = p.split("/");
    for (let i = 1; i < segs.length; i++) {
      const dir = segs.slice(0, i).join("/");
      if (pathSet.has(dir)) {
        problems.push(`${JSON.stringify(dir)} is a file but ${JSON.stringify(p)} needs it to be a directory`);
      }
    }
  }
  if (problems.length > 0) {
    throw new Error(`cannot emit output, ${problems.length} problem(s):\n${problems.map((m) => `  - ${m}`).join("\n")}`);
  }
  return valid
    .map((e) => ({ path: e.file.path, contents: toBytes(e.file.contents) }))
    .sort((a, b) => byCodeUnit(a.path, b.path));
}

export function manifestOf(files: readonly FileRecord[]): readonly ManifestEntry[] {
  return files
    .map((f) => {
      const bytes = toBytes(f.contents);
      return { path: f.path, bytes: bytes.byteLength, sha256: createHash("sha256").update(bytes).digest("hex") };
    })
    .sort((a, b) => byCodeUnit(a.path, b.path));
}

/**
 * Absolute path with every existing ancestor resolved through symlinks (and, on
 * case-insensitive file systems, to its on-disk spelling), so the guard compares
 * the directories that will really be written, not their spellings. The parts
 * that do not exist yet are appended unchanged.
 */
export function canonicalPath(p: string): string {
  const abs = resolve(p);
  const missing: string[] = [];
  let head = abs;
  for (;;) {
    try {
      return join(realpathSync.native(head), ...missing);
    } catch (e) {
      const code = (e as NodeJS.ErrnoException).code;
      if (code !== "ENOENT" && code !== "ENOTDIR") throw e;
    }
    const parent = dirname(head);
    if (parent === head) return abs;
    missing.unshift(basename(head));
    head = parent;
  }
}

const isInside = (child: string, parent: string): boolean => child === parent || child.startsWith(parent.endsWith(sep) ? parent : parent + sep);

export async function writeOutput(
  outDir: string,
  files: readonly FileRecord[],
  guard: Readonly<{ mustNotContain: readonly string[]; mustNotBeInside: readonly string[] }>,
): Promise<readonly ManifestEntry[]> {
  const out = resolve(outDir);
  const real = canonicalPath(out); // guard on the real location (symlinked parents, see test)
  const refuse = (why: string): never => {
    throw new Error(`refusing to write output to ${out}: ${why}`);
  };
  const via = real === out ? "" : ` (really ${real})`;
  if (real === parse(real).root) refuse(`it is the file system root${via}`);
  const home = canonicalPath(homedir());
  if (isInside(home, real)) refuse(`it is the home directory or one of its parents${via}`);
  for (const raw of guard.mustNotContain) {
    const m = canonicalPath(raw);
    if (isInside(m, real)) refuse(`it is, or contains, ${m}${via}`);
  }
  for (const raw of guard.mustNotBeInside) {
    const m = canonicalPath(raw);
    if (isInside(real, m)) refuse(`it is inside ${m}${via}`);
  }
  const problems: string[] = [];
  for (const f of files) {
    for (const p of validateOutputPath(f.path)) problems.push(`${JSON.stringify(f.path)}: ${p}`);
  }
  if (problems.length > 0) throw new Error(`refusing to write invalid paths:\n${problems.map((m) => `  - ${m}`).join("\n")}`);

  const parent = dirname(out);
  await mkdir(parent, { recursive: true });
  const tmp = await mkdtemp(join(parent, `.${basename(out)}.tmp-`));
  try {
    for (const f of files) {
      const target = join(tmp, ...f.path.split("/"));
      await mkdir(dirname(target), { recursive: true });
      await writeFile(target, toBytes(f.contents));
    }
  } catch (err) {
    await rm(tmp, { recursive: true, force: true });
    throw err;
  }
  const old = join(parent, `.${basename(out)}.old-${basename(tmp).split("-").pop() ?? "x"}`);
  let movedOld = false;
  try {
    try {
      await rename(out, old);
      movedOld = true;
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code !== "ENOENT") throw err;
    }
    await rename(tmp, out);
  } catch (err) {
    if (movedOld) await rename(old, out).catch(() => undefined);
    await rm(tmp, { recursive: true, force: true });
    throw err;
  }
  if (movedOld) await rm(old, { recursive: true, force: true });
  return manifestOf(files);
}
