// Route <-> output path mapping and relative hrefs (spec §4).

const SEGMENT = /^[A-Za-z0-9._~-]+$/;

export function isRouteSegment(segment: string): boolean {
  return SEGMENT.test(segment) && segment !== "." && segment !== "..";
}

export function validateRoute(route: string): void {
  if (typeof route !== "string" || !route.startsWith("/")) {
    throw new Error(`invalid route ${JSON.stringify(route)}: must start with "/"`);
  }
  if (route === "/") return;
  const segments = route.slice(1).split("/");
  for (let i = 0; i < segments.length; i++) {
    const seg = segments[i] ?? "";
    const last = i === segments.length - 1;
    if (seg === "") {
      if (last) continue;
      throw new Error(`invalid route ${JSON.stringify(route)}: empty segment`);
    }
    if (!isRouteSegment(seg)) {
      throw new Error(`invalid route ${JSON.stringify(route)}: segment ${JSON.stringify(seg)} is not allowed (use A-Z a-z 0-9 . _ ~ -; no "."/".." , query or fragment)`);
    }
  }
}

export function routeToOutputPath(route: string): string {
  validateRoute(route);
  if (route === "/") return "index.html";
  if (route.endsWith("/")) return `${route.slice(1)}index.html`;
  const last = route.slice(route.lastIndexOf("/") + 1);
  if (!/[^.]\.[A-Za-z0-9]+$/.test(last)) {
    throw new Error(`ambiguous route ${JSON.stringify(route)}: use ${route}/ or ${route}.html`);
  }
  return route.slice(1);
}

export function outputPathToRoute(path: string): string {
  let route: string;
  if (path === "index.html") route = "/";
  else if (path.endsWith("/index.html")) route = `/${path.slice(0, -"index.html".length)}`;
  else route = `/${path}`;
  validateRoute(route);
  return route;
}

export function validateOrigin(origin: string): void {
  let ok = false;
  if (typeof origin === "string" && /^https?:\/\/[^/?#\s]+$/.test(origin)) {
    try { ok = new URL(origin).origin === origin; } catch { ok = false; }
  }
  if (!ok) {
    throw new Error(`invalid origin ${JSON.stringify(origin)}: expected scheme://host[:port] (lowercase host, no path, query, fragment or trailing slash)`);
  }
}

function splitTarget(to: string): { route: string; query: string; fragment: string } {
  let rest = to;
  let fragment = "";
  const h = rest.indexOf("#");
  if (h >= 0) { fragment = rest.slice(h); rest = rest.slice(0, h); }
  let query = "";
  const q = rest.indexOf("?");
  if (q >= 0) { query = rest.slice(q); rest = rest.slice(0, q); }
  return { route: rest, query, fragment };
}

export function routeOfTarget(to: string): string | undefined {
  if (to.startsWith("#")) return undefined;
  return splitTarget(to).route;
}

export function relativeHref(fromRoute: string, to: string): string {
  validateRoute(fromRoute);
  const t = splitTarget(to);
  const sameRoute = to.startsWith("#") || t.route === fromRoute;
  if (to.startsWith("#")) return to;
  validateRoute(t.route);
  if (sameRoute && (t.query !== "" || t.fragment !== "")) {
    return t.query !== "" ? `${t.query}${t.fragment}` : t.fragment;
  }
  const fromSegs = fromRoute.split("/").slice(1);
  const fromDir = fromSegs.slice(0, -1); // trailing "" (directory route) or file name
  const toSegs = t.route.split("/").slice(1);
  const file = toSegs.pop() ?? "";
  const toDir = toSegs;
  let common = 0;
  while (common < fromDir.length && common < toDir.length && fromDir[common] === toDir[common]) common++;
  const ups = fromDir.length - common;
  const rest = toDir.slice(common);
  let rel = "../".repeat(ups) + rest.map((s) => `${s}/`).join("") + file;
  if (rel === "") rel = "./";
  return rel + t.query + t.fragment;
}
