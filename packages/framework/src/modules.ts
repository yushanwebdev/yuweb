// Opt-in browser modules: type stripping and dependency graph (spec §9).
import { readFile, stat } from "node:fs/promises";
import { stripTypeScriptTypes } from "node:module";
import { join, resolve } from "node:path";
import { posix } from "node:path";
import type { FileRecord } from "./emit.ts";

export type ModuleGraph = Readonly<{
  files: readonly FileRecord[];
  pages: ReadonlyMap<string, Readonly<{ script: string; preloads: readonly string[]; styles: readonly string[] }>>;
}>;

const byCodeUnit = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);
const PREFIX = "assets/modules/";

/** Strip types; suppresses only Node's ExperimentalWarning for this API. */
export function stripTypes(source: string): string {
  const original = process.emitWarning;
  const patched = (warning: string | Error, ...rest: unknown[]): void => {
    const first = rest[0];
    const type = typeof first === "string" ? first : (first as { type?: string } | undefined)?.type;
    const name = typeof warning === "string" ? type : (type ?? warning.name);
    const message = typeof warning === "string" ? warning : warning.message;
    if (name === "ExperimentalWarning" && /strip/i.test(message)) return;
    (original as (...a: unknown[]) => void).call(process, warning, ...rest);
  };
  process.emitWarning = patched as typeof process.emitWarning;
  try {
    return stripTypeScriptTypes(source, { mode: "strip" });
  } finally {
    process.emitWarning = original;
  }
}

/** Replace comments with spaces (keeping newlines) so specifier scanning ignores them. */
function maskComments(src: string): string {
  let out = "";
  let i = 0;
  const n = src.length;
  while (i < n) {
    const c = src.charAt(i);
    const d = src.charAt(i + 1);
    if (c === "/" && d === "/") {
      while (i < n && src.charAt(i) !== "\n") { out += " "; i++; }
    } else if (c === "/" && d === "*") {
      out += "  "; i += 2;
      while (i < n && !(src.charAt(i) === "*" && src.charAt(i + 1) === "/")) {
        out += src.charAt(i) === "\n" ? "\n" : " "; i++;
      }
      if (i < n) { out += "  "; i += 2; }
    } else if (c === '"' || c === "'" || c === "`") {
      out += c; i++;
      while (i < n && src.charAt(i) !== c) {
        if (src.charAt(i) === "\\") { out += src.charAt(i); i++; }
        if (i < n) { out += src.charAt(i); i++; }
        if (c !== "`" && src.charAt(i) === "\n") break;
      }
      if (i < n) { out += src.charAt(i); i++; }
    } else { out += c; i++; }
  }
  return out;
}

type Dep = Readonly<{ specifier: string; dynamic: boolean }>;

export function scanDependencies(stripped: string, problems: string[], where: string): readonly Dep[] {
  const src = maskComments(stripped);
  const deps: Dep[] = [];
  for (const m of src.matchAll(/\bimport\s*(["'])([^"'\n]*)\1/g)) deps.push({ specifier: m[2] ?? "", dynamic: false });
  for (const m of src.matchAll(/\b(?:import|export)\b[^;"'`()]*?\bfrom\s*(["'])([^"'\n]*)\1/g)) {
    deps.push({ specifier: m[2] ?? "", dynamic: false });
  }
  for (const m of src.matchAll(/\bimport\s*\(/g)) {
    const rest = src.slice((m.index ?? 0) + m[0].length);
    const lit = /^\s*(["'])([^"'\n]*)\1\s*[),]/.exec(rest);
    if (lit === null) problems.push(`${where}: dynamic import() must take a string literal specifier`);
    else deps.push({ specifier: lit[2] ?? "", dynamic: true });
  }
  return deps;
}

type Loaded = Readonly<{ stripped: string; deps: readonly (Readonly<{ target: string; dynamic: boolean }>)[] }>;

export async function compileModules(modulesDir: string, entries: readonly string[]): Promise<ModuleGraph> {
  const dir = resolve(modulesDir);
  const names = [...new Set(entries)].sort(byCodeUnit);
  const problems: string[] = [];
  const cache = new Map<string, Loaded | null>();
  const exists = async (file: string): Promise<boolean> => (await stat(file).catch(() => undefined))?.isFile() === true;

  const load = async (rel: string): Promise<Loaded | null> => {
    const cached = cache.get(rel);
    if (cached !== undefined) return cached;
    cache.set(rel, null);
    const abs = join(dir, ...rel.split("/"));
    const where = `module ${rel}`;
    let stripped: string;
    try {
      stripped = stripTypes(await readFile(abs, "utf8"));
    } catch (err) {
      problems.push(`${where}: ${(err as Error).message}`);
      return null;
    }
    const deps: { target: string; dynamic: boolean }[] = [];
    for (const dep of scanDependencies(stripped, problems, where)) {
      const s = dep.specifier;
      if (!s.startsWith("./") && !s.startsWith("../")) {
        problems.push(`${where}: import ${JSON.stringify(s)} must be a relative specifier ending in .js (bare specifiers are not allowed)`);
        continue;
      }
      if (!s.endsWith(".js")) {
        problems.push(`${where}: import ${JSON.stringify(s)} must end in .js (it is mapped to the .ts source)`);
        continue;
      }
      const target = posix.normalize(posix.join(posix.dirname(rel), `${s.slice(0, -3)}.ts`));
      if (target.startsWith("../") || target === ".." || posix.isAbsolute(target)) {
        problems.push(`${where}: import ${JSON.stringify(s)} escapes the modules directory`);
        continue;
      }
      if (!(await exists(join(dir, ...target.split("/"))))) {
        problems.push(`${where}: import ${JSON.stringify(s)} does not match an existing ${target}`);
        continue;
      }
      deps.push({ target, dynamic: dep.dynamic });
    }
    const loaded: Loaded = { stripped, deps };
    cache.set(rel, loaded);
    return loaded;
  };

  const entryInfo = new Map<string, { rel: string; statics: Set<string> }>();
  const reached = new Set<string>();
  for (const name of names) {
    if (!/^[A-Za-z0-9][A-Za-z0-9_-]*$/.test(name)) {
      problems.push(`unknown module ${JSON.stringify(name)}: invalid module name`);
      continue;
    }
    const rel = `${name}.ts`;
    if (!(await exists(join(dir, rel)))) {
      problems.push(`unknown module ${JSON.stringify(name)}: expected ${rel} in the modules directory`);
      continue;
    }
    // static closure
    const statics = new Set<string>();
    const stack = [rel];
    while (stack.length > 0) {
      const cur = stack.pop() as string;
      if (statics.has(cur)) continue;
      statics.add(cur);
      const loaded = await load(cur);
      for (const d of loaded?.deps ?? []) if (!d.dynamic) stack.push(d.target);
    }
    // full closure (static + dynamic)
    const all = new Set<string>();
    const stack2 = [rel];
    while (stack2.length > 0) {
      const cur = stack2.pop() as string;
      if (all.has(cur)) continue;
      all.add(cur);
      const loaded = await load(cur);
      for (const d of loaded?.deps ?? []) stack2.push(d.target);
    }
    for (const r of all) reached.add(r);
    statics.delete(rel);
    entryInfo.set(name, { rel, statics });
  }
  if (problems.length > 0) {
    const unique = [...new Set(problems)];
    throw new Error(`module problems (${unique.length}):\n${unique.map((p) => `  - ${p}`).join("\n")}`);
  }

  const files: FileRecord[] = [];
  for (const rel of [...reached].sort(byCodeUnit)) {
    const loaded = cache.get(rel);
    if (loaded === undefined || loaded === null) continue;
    files.push({ path: `${PREFIX}${rel.slice(0, -3)}.js`, contents: loaded.stripped });
  }
  const pages = new Map<string, { script: string; preloads: readonly string[]; styles: readonly string[] }>();
  for (const [name, info] of entryInfo) {
    const cssRel = `${name}.css`;
    const cssFile = join(dir, cssRel);
    const styles: string[] = [];
    if (await exists(cssFile)) {
      files.push({ path: `${PREFIX}${cssRel}`, contents: new Uint8Array(await readFile(cssFile)) });
      styles.push(`/${PREFIX}${cssRel}`);
    }
    pages.set(name, {
      script: `/${PREFIX}${name}.js`,
      preloads: [...info.statics].map((r) => `/${PREFIX}${r.slice(0, -3)}.js`).sort(byCodeUnit),
      styles,
    });
  }
  files.sort((a, b) => byCodeUnit(a.path, b.path));
  return { files, pages };
}

