// Authoring API (spec §10).
import type { Html } from "./html.ts";
import { validateOrigin } from "./routes.ts";

export type SiteConfig = Readonly<{
  origin?: string | undefined;
  lang?: string;
  staticDir?: string;
  routesDir?: string;
  modulesDir?: string;
  outDir?: string;
}>;

const KEYS = ["origin", "lang", "staticDir", "routesDir", "modulesDir", "outDir"] as const;

export function defineSite(config: SiteConfig): SiteConfig {
  if (typeof config !== "object" || config === null || Array.isArray(config)) {
    throw new Error("defineSite(): config must be an object");
  }
  const input = config as Record<string, unknown>;
  const problems: string[] = [];
  for (const key of Object.keys(input)) {
    if (!(KEYS as readonly string[]).includes(key)) problems.push(`unknown key "${key}"`);
  }
  const out: Record<string, unknown> = {};
  for (const key of KEYS) {
    const v = input[key];
    if (v === undefined) continue;
    if (typeof v !== "string" || v === "") {
      problems.push(`"${key}" must be a non-empty string`);
      continue;
    }
    if (key === "origin") {
      try { validateOrigin(v); } catch (e) { problems.push((e as Error).message); continue; }
    }
    if (key === "staticDir" || key === "routesDir" || key === "modulesDir") {
      const norm = v.replace(/\\/g, "/");
      if (norm.startsWith("/") || /^[A-Za-z]:/.test(norm) || norm.split("/").includes("..")) {
        problems.push(`"${key}" must be a relative path inside the site directory`);
        continue;
      }
    }
    out[key] = v;
  }
  if (problems.length > 0) throw new Error(`defineSite(): invalid config:\n${problems.map((p) => `  - ${p}`).join("\n")}`);
  return Object.freeze(out) as SiteConfig;
}

export type SiteInfo = Readonly<{ origin: string | undefined; lang: string; siteDir: string }>;
export type BuildContext = Readonly<{ site: SiteInfo }>;
export type PageContext = Readonly<{
  route: string;
  site: SiteInfo;
  href: (to: string) => string;
  canonical: string | undefined;
  assets: Html;
  routes: readonly string[];
}>;
export type FileContext = Omit<PageContext, "assets" | "canonical">;

const defBrand = Symbol.for("yuweb.routeDef");

export type EntryList<E> = readonly Readonly<{ params: Readonly<Record<string, string>>; data: E }>[];

export type PageDef = Readonly<{
  [defBrand]: true;
  kind: "page";
  modules: readonly string[];
  render: (ctx: PageContext) => Html | Promise<Html>;
}>;
export type DynamicPageDef = Readonly<{
  [defBrand]: true;
  kind: "dynamicPage";
  modules: readonly string[];
  entries: (ctx: BuildContext) => EntryList<unknown> | Promise<EntryList<unknown>>;
  render: (ctx: PageContext, data: never) => Html | Promise<Html>;
}>;
export type FileDef = Readonly<{
  [defBrand]: true;
  kind: "file";
  render: (ctx: FileContext) => string | Uint8Array | null | Promise<string | Uint8Array | null>;
}>;
export type RouteDef = PageDef | DynamicPageDef | FileDef;

export function isRouteDef(value: unknown): value is RouteDef {
  return typeof value === "object" && value !== null && defBrand in value;
}

export function page(def: Readonly<{
  modules?: readonly string[];
  render: (ctx: PageContext) => Html | Promise<Html>;
}>): RouteDef {
  return Object.freeze({ [defBrand]: true as const, kind: "page" as const, modules: Object.freeze([...(def.modules ?? [])]), render: def.render });
}

export function dynamicPage<E>(def: Readonly<{
  entries: (ctx: BuildContext) => EntryList<E> | Promise<EntryList<E>>;
  modules?: readonly string[];
  render: (ctx: PageContext, data: E) => Html | Promise<Html>;
}>): RouteDef {
  return Object.freeze({
    [defBrand]: true as const,
    kind: "dynamicPage" as const,
    modules: Object.freeze([...(def.modules ?? [])]),
    entries: def.entries as DynamicPageDef["entries"],
    render: def.render as DynamicPageDef["render"],
  });
}

export function file(def: Readonly<{
  render: (ctx: FileContext) => string | Uint8Array | null | Promise<string | Uint8Array | null>;
}>): RouteDef {
  return Object.freeze({ [defBrand]: true as const, kind: "file" as const, render: def.render });
}
