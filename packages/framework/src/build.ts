// The build pipeline (spec §11).
import { readFile, mkdir, stat, writeFile } from "node:fs/promises";
import { dirname, join, resolve, sep } from "node:path";
import { pathToFileURL } from "node:url";
import { listFiles } from "./content.ts";
import { canonicalPath, planEmit, writeOutput, type FileRecord, type ManifestEntry } from "./emit.ts";
import { html, isHtml, renderToString, trusted, type Html } from "./html.ts";
import { compileModules, type ModuleGraph } from "./modules.ts";
import { isRouteSegment, outputPathToRoute, relativeHref, routeOfTarget, routeToOutputPath, validateRoute } from "./routes.ts";
import {
  defineSite, isRouteDef,
  type DynamicPageDef, type FileContext, type PageContext, type RouteDef, type SiteConfig, type SiteInfo,
} from "./site.ts";

export type BuildResult = Readonly<{
  manifest: readonly ManifestEntry[];
  pages: readonly Readonly<{ route: string; path: string; modules: readonly string[] }>[];
}>;

const byCodeUnit = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

function fail(problems: readonly string[]): never {
  throw new Error(`build failed, ${problems.length} problem(s):\n${problems.map((p) => `  - ${p}`).join("\n")}`);
}

async function isDir(p: string): Promise<boolean> {
  return (await stat(p).catch(() => undefined))?.isDirectory() === true;
}
async function isFileAt(p: string): Promise<boolean> {
  return (await stat(p).catch(() => undefined))?.isFile() === true;
}

const BRACKET = /^\[([A-Za-z_][A-Za-z0-9_]*)\]$/;

type RoutePattern = Readonly<{ pattern: string; params: readonly string[] }>;

/** Route file path (relative to routesDir, with .ts) -> route pattern. */
function patternOfFile(rel: string): RoutePattern {
  const segs = rel.slice(0, -".ts".length).split("/");
  const params: string[] = [];
  const mapped = segs.map((seg) => {
    if (seg.includes("[") || seg.includes("]")) {
      const m = BRACKET.exec(seg);
      if (m === null) throw new Error(`${rel}: "${seg}" is not a valid dynamic segment (a [param] must be a whole segment)`);
      params.push(m[1] as string);
      return seg;
    }
    return seg;
  });
  const last = mapped[mapped.length - 1] as string;
  const dirs = mapped.slice(0, -1);
  let pattern: string;
  if (last === "index") pattern = `/${dirs.map((d) => `${d}/`).join("")}`;
  else if (!BRACKET.test(last) && last.includes(".")) pattern = `/${[...dirs, last].join("/")}`;
  else pattern = `/${[...dirs, last].join("/")}/`;
  return { pattern, params };
}

type Job = Readonly<{ route: string; source: string; def: RouteDef; data: unknown }>;

function assetsFor(route: string, graph: ModuleGraph | undefined, names: readonly string[]): { assets: Html; scriptTags: readonly string[] } {
  if (graph === undefined || names.length === 0) return { assets: trusted(""), scriptTags: [] };
  const styles: string[] = [];
  const preloads: string[] = [];
  const scripts: string[] = [];
  for (const name of names) {
    const info = graph.pages.get(name);
    if (info === undefined) continue;
    for (const s of info.styles) if (!styles.includes(s)) styles.push(s);
    for (const s of info.preloads) if (!preloads.includes(s)) preloads.push(s);
    if (!scripts.includes(info.script)) scripts.push(info.script);
  }
  const rel = (to: string): string => relativeHref(route, to);
  const parts: Html[] = [
    ...styles.map((s) => html`<link rel="stylesheet" href="${rel(s)}">`),
    ...preloads.map((s) => html`<link rel="modulepreload" href="${rel(s)}">`),
    ...scripts.map((s) => html`<script type="module" src="${rel(s)}"></script>`),
  ];
  return {
    assets: html`${parts.map((p) => html`${p}\n`)}`,
    scriptTags: scripts.map((s) => renderToString(html`<script type="module" src="${rel(s)}"></script>`)),
  };
}

export async function build(
  o: Readonly<{ siteDir: string; outDir?: string; manifestPath?: string }>,
): Promise<BuildResult> {
  const siteDir = resolve(o.siteDir);
  if (!(await isDir(siteDir))) throw new Error(`site directory not found: ${o.siteDir}`);

  // 1. config
  const configFile = join(siteDir, "site.config.ts");
  let config: SiteConfig = {};
  if (await isFileAt(configFile)) {
    let mod: { default?: unknown };
    try {
      mod = (await import(pathToFileURL(configFile).href)) as { default?: unknown };
    } catch (err) {
      return fail([`site.config.ts: failed to load: ${(err as Error).message}`]);
    }
    if (mod.default === undefined) return fail(["site.config.ts: must default-export defineSite({...})"]);
    try {
      config = defineSite(mod.default as SiteConfig);
    } catch (err) {
      return fail([`site.config.ts: ${(err as Error).message}`]);
    }
  }
  const staticDir = resolve(siteDir, config.staticDir ?? "static");
  const routesDir = resolve(siteDir, config.routesDir ?? "routes");
  const modulesDir = resolve(siteDir, config.modulesDir ?? "modules");
  const outDir = o.outDir !== undefined ? resolve(o.outDir)
    : config.outDir !== undefined ? resolve(siteDir, config.outDir) : join(siteDir, "dist");
  const manifestPath = o.manifestPath === undefined ? undefined : resolve(o.manifestPath);
  // Compare real locations: a symlinked parent must not hide that the manifest is inside the output.
  const realOut = canonicalPath(outDir);
  const realManifest = manifestPath === undefined ? undefined : canonicalPath(manifestPath);
  if (realManifest !== undefined && (realManifest === realOut || realManifest.startsWith(realOut + sep))) {
    throw new Error(`manifest path ${o.manifestPath} must be outside the output directory`);
  }
  const site: SiteInfo = Object.freeze({ origin: config.origin, lang: config.lang ?? "en", siteDir });

  // 2. authored files
  const authored: FileRecord[] = [];
  if (await isDir(staticDir)) {
    for (const rel of await listFiles(staticDir, { recursive: true })) {
      authored.push({ path: rel, contents: new Uint8Array(await readFile(join(staticDir, ...rel.split("/")))) });
    }
  }

  // 3. route files
  const problems: string[] = [];
  const defs: { rel: string; def: RouteDef; pattern: RoutePattern }[] = [];
  if (await isDir(routesDir)) {
    const files = (await listFiles(routesDir, { extension: ".ts", recursive: true }))
      .filter((f) => !f.endsWith(".d.ts") && !f.split("/").some((s) => s.startsWith("_")));
    for (const rel of files) {
      let pattern: RoutePattern;
      try { pattern = patternOfFile(rel); } catch (err) { problems.push((err as Error).message); continue; }
      let def: unknown;
      try {
        def = ((await import(pathToFileURL(join(routesDir, ...rel.split("/"))).href)) as { default?: unknown }).default;
      } catch (err) {
        problems.push(`routes/${rel}: failed to load: ${(err as Error).message}`);
        continue;
      }
      if (!isRouteDef(def)) {
        problems.push(`routes/${rel}: must default-export page(), dynamicPage() or file()`);
        continue;
      }
      if (def.kind === "dynamicPage" && pattern.params.length === 0) {
        problems.push(`routes/${rel}: dynamicPage() needs a [param] segment in its file path`);
        continue;
      }
      if (def.kind !== "dynamicPage" && pattern.params.length > 0) {
        problems.push(`routes/${rel}: a [param] file path needs dynamicPage()`);
        continue;
      }
      defs.push({ rel, def, pattern });
    }
  }
  if (problems.length > 0) fail(problems);

  // 4. resolve routes
  const jobs: Job[] = [];
  const seen = new Map<string, string>();
  const buildCtx = Object.freeze({ site });
  for (const { rel, def, pattern } of defs) {
    const source = `routes/${rel}`;
    const add = (route: string, data: unknown): void => {
      try { validateRoute(route); } catch (err) { problems.push(`${source}: ${(err as Error).message}`); return; }
      const prior = seen.get(route);
      if (prior !== undefined) {
        problems.push(`route ${route} is defined twice: ${prior} and ${source}`);
        return;
      }
      seen.set(route, source);
      jobs.push({ route, source, def, data });
    };
    if (def.kind !== "dynamicPage") { add(pattern.pattern, undefined); continue; }
    let entries: Awaited<ReturnType<DynamicPageDef["entries"]>>;
    try {
      entries = await def.entries(buildCtx);
    } catch (err) {
      problems.push(`${source}: entries() failed: ${(err as Error).message}`);
      continue;
    }
    if (!Array.isArray(entries)) { problems.push(`${source}: entries() must return an array`); continue; }
    entries.forEach((entry, i) => {
      const params = entry?.params;
      if (typeof params !== "object" || params === null) {
        problems.push(`${source}: entries()[${i}] needs a params object`);
        return;
      }
      const keys = Object.keys(params).sort(byCodeUnit);
      const want = [...pattern.params].sort(byCodeUnit);
      if (keys.join("\0") !== want.join("\0")) {
        problems.push(`${source}: entries()[${i}] params must be exactly {${want.join(", ")}}, got {${keys.join(", ")}}`);
        return;
      }
      let route = pattern.pattern;
      for (const name of pattern.params) {
        const value = (params as Record<string, unknown>)[name];
        if (typeof value !== "string" || !isRouteSegment(value)) {
          problems.push(`${source}: entries()[${i}] param ${name}=${JSON.stringify(value)} is not a valid route segment`);
          return;
        }
        route = route.replace(`[${name}]`, value);
      }
      add(route, entry.data);
    });
  }
  const outputs = new Map<string, Job>();
  for (const job of jobs) {
    try {
      const path = routeToOutputPath(job.route);
      if (job.def.kind !== "file" && !path.endsWith(".html")) {
        problems.push(`${job.source}: page route ${job.route} must have a .html output path (got ${path}); use file() for other formats`);
        continue;
      }
      outputs.set(path, job);
    } catch (err) {
      problems.push(`${job.source}: ${(err as Error).message}`);
    }
  }
  if (problems.length > 0) fail(problems);

  // 5. modules
  const moduleNames: string[] = [];
  for (const job of jobs) {
    if (job.def.kind === "file") continue;
    const m: unknown = job.def.modules;
    if (!Array.isArray(m) || m.some((x) => typeof x !== "string")) {
      problems.push(`${job.source}: modules must be an array of module names`);
      continue;
    }
    for (const name of m as string[]) if (!moduleNames.includes(name)) moduleNames.push(name);
  }
  if (problems.length > 0) fail(problems);
  let graph: ModuleGraph | undefined;
  if (moduleNames.length > 0) {
    try { graph = await compileModules(modulesDir, moduleNames); } catch (err) { return fail([(err as Error).message]); }
  }

  // 6. render
  const authoredHtmlRoutes: string[] = [];
  for (const f of authored) {
    if (!f.path.endsWith(".html")) continue;
    try { authoredHtmlRoutes.push(outputPathToRoute(f.path)); } catch { /* not routable; link check still sees the path */ }
  }
  const pageJobs = jobs.filter((j) => j.def.kind !== "file").sort((a, b) => byCodeUnit(a.route, b.route));
  const fileJobs = jobs.filter((j) => j.def.kind === "file").sort((a, b) => byCodeUnit(a.route, b.route));
  const htmlRoutes: readonly string[] = [...new Set([...pageJobs.map((j) => j.route), ...authoredHtmlRoutes])].sort(byCodeUnit);

  const generated: FileRecord[] = graph === undefined ? [] : [...graph.files];
  const targets: { route: string; from: string; target: string }[] = [];
  const renderProblems: string[] = [];
  const pageResults: { route: string; path: string; modules: readonly string[] }[] = [];

  const baseCtx = (route: string): FileContext => ({
    route,
    site,
    routes: htmlRoutes,
    href: (to: string): string => {
      const result = relativeHref(route, to);
      const target = routeOfTarget(to);
      if (target !== undefined) targets.push({ route, from: route, target });
      return result;
    },
  });

  for (const job of pageJobs) {
    const def = job.def;
    if (def.kind === "file") continue;
    const modules = [...def.modules];
    const { assets, scriptTags } = assetsFor(job.route, graph, modules);
    const ctx: PageContext = {
      ...baseCtx(job.route),
      canonical: site.origin === undefined ? undefined : site.origin + job.route,
      assets,
    };
    let result: unknown;
    try {
      result = def.kind === "page" ? await def.render(ctx) : await (def.render as (c: PageContext, d: unknown) => Html | Promise<Html>)(ctx, job.data);
    } catch (err) {
      renderProblems.push(`route ${job.route} (${job.source}): render failed: ${(err as Error).message}`);
      continue;
    }
    if (!isHtml(result)) {
      renderProblems.push(`route ${job.route} (${job.source}): render must return html\`...\` output`);
      continue;
    }
    const text = renderToString(result);
    if (!/^\s*<!doctype html/i.test(text)) {
      renderProblems.push(`route ${job.route} (${job.source}): page must render a complete document starting with <!doctype html>`);
      continue;
    }
    if (modules.length === 0) {
      for (const [re, label] of [
        [/<script/i, "<script"], [/modulepreload/i, "modulepreload"], [/importmap/i, 'type="importmap"'], [/application\/json/i, "application/json data block"],
      ] as const) {
        if (re.test(text)) {
          renderProblems.push(`route ${job.route} (${job.source}): page contains ${label} but does not opt into any module (add modules: ["name"] and render ctx.assets)`);
        }
      }
    } else {
      for (const tag of scriptTags) {
        if (!text.includes(tag)) {
          renderProblems.push(`route ${job.route} (${job.source}): page opts into modules but does not render ctx.assets (missing ${tag})`);
        }
      }
    }
    const path = routeToOutputPath(job.route);
    generated.push({ path, contents: text });
    pageResults.push({ route: job.route, path, modules });
  }

  for (const job of fileJobs) {
    const def = job.def;
    if (def.kind !== "file") continue;
    try {
      const result = await def.render(baseCtx(job.route));
      if (result === null) continue;
      if (typeof result !== "string" && !(result instanceof Uint8Array)) {
        renderProblems.push(`route ${job.route} (${job.source}): file() must return a string, bytes or null`);
        continue;
      }
      generated.push({ path: routeToOutputPath(job.route), contents: result });
    } catch (err) {
      renderProblems.push(`route ${job.route} (${job.source}): render failed: ${(err as Error).message}`);
    }
  }

  // 7. link check
  const known = new Set<string>();
  for (const f of [...generated, ...authored]) {
    known.add(`/${f.path}`);
    if (f.path === "index.html") known.add("/");
    else if (f.path.endsWith("/index.html")) known.add(`/${f.path.slice(0, -"index.html".length)}`);
  }
  const reported = new Set<string>();
  for (const t of targets) {
    if (known.has(t.target)) continue;
    const key = `${t.from}\0${t.target}`;
    if (reported.has(key)) continue;
    reported.add(key);
    renderProblems.push(`route ${t.from}: broken link to ${t.target} (no generated route, authored file or static file has that path)`);
  }
  if (renderProblems.length > 0) fail(renderProblems);

  // 9. emit
  const files = planEmit({ generated, authored });
  const manifest = await writeOutput(outDir, files, {
    mustNotContain: [siteDir, routesDir, staticDir, modulesDir, configFile],
    mustNotBeInside: [routesDir, staticDir, modulesDir],
  });
  if (manifestPath !== undefined) {
    await mkdir(dirname(manifestPath), { recursive: true });
    await writeFile(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);
  }
  return { manifest, pages: pageResults.sort((a, b) => byCodeUnit(a.route, b.route)) };
}
