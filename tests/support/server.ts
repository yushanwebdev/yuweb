// One process serving the four spec §14 output dirs. Run: node tests/support/server.ts
import http from "node:http";
import path from "node:path";
import { createStaticHandler } from "@yuweb/framework/serve";
import { html, relativeHref, renderToString } from "@yuweb/framework";
import type { PageContext } from "@yuweb/framework";
import { contactPage, validateContact } from "../../sites/personal/lib/contact.ts";
import { PORTS, HOST } from "./ports.ts";

const root = path.resolve(import.meta.dirname, "../..");
const MAX_BODY = 16 * 1024;

type Handler = ReturnType<typeof createStaticHandler>;

const dirs = [
  [PORTS.personal, ".out/personal"],
  [PORTS.form, ".out/personal-form"],
  [PORTS.fixture, ".out/fixture"],
  [PORTS.origin, ".out/personal-origin"],
] as const;

// POST counters. Keyed by the `tid` cookie / `x-test-id` header so that the three
// browser projects can run in parallel without disturbing each other's counts.
const posts = new Map<string, number>();
let totalPosts = 0;

function testId(req: http.IncomingMessage): string {
  const header = req.headers["x-test-id"];
  if (typeof header === "string") return header;
  const m = /(?:^|;\s*)tid=([^;]+)/.exec(req.headers.cookie ?? "");
  return m?.[1] ?? "";
}

function json(res: http.ServerResponse, status: number, body: unknown): void {
  res.writeHead(status, { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" });
  res.end(JSON.stringify(body));
}

function readBody(req: http.IncomingMessage): Promise<string | "too-large"> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let size = 0;
    let tooLarge = false;
    req.on("data", (c: Buffer) => {
      size += c.length;
      if (size > MAX_BODY) tooLarge = true;
      else chunks.push(c);
    });
    req.on("end", () => resolve(tooLarge ? "too-large" : Buffer.concat(chunks).toString("utf8")));
    req.on("error", reject);
  });
}

function contactContext(): PageContext {
  return {
    route: "/contact/",
    site: { origin: undefined, lang: "en", siteDir: "" },
    href: (to: string) => relativeHref("/contact/", to),
    canonical: undefined,
    assets: html``,
    routes: [],
  };
}

async function contactPost(req: http.IncomingMessage, res: http.ServerResponse): Promise<void> {
  const body = await readBody(req);
  if (body === "too-large") {
    res.writeHead(413, { "content-type": "text/plain; charset=utf-8", connection: "close" });
    res.end("Payload too large");
    return;
  }
  const type = (req.headers["content-type"] ?? "").split(";")[0]?.trim().toLowerCase();
  if (type !== "application/x-www-form-urlencoded") {
    res.writeHead(415, { "content-type": "text/plain; charset=utf-8" });
    res.end("Unsupported media type");
    return;
  }
  const id = testId(req);
  posts.set(id, (posts.get(id) ?? 0) + 1);
  totalPosts += 1;
  const fields: Record<string, string> = {};
  for (const [k, v] of new URLSearchParams(body)) fields[k] = v;
  const { values, errors } = validateContact(fields);
  if (Object.keys(errors).length > 0) {
    const page = await contactPage(contactContext(), { action: "/contact/", values, errors });
    res.writeHead(422, { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" });
    res.end(renderToString(page));
    return;
  }
  res.writeHead(303, { location: "/contact/sent/", "cache-control": "no-store" });
  res.end();
}

function start(port: number, dir: string, form: boolean): http.Server {
  const handler: Handler = createStaticHandler(path.join(root, dir));
  const server = http.createServer((req, res) => {
    void (async () => {
      const pathname = new URL(req.url ?? "/", "http://x").pathname;
      if (form) {
        if (pathname === "/__test/posts" && req.method === "GET") {
          const q = new URL(req.url ?? "/", "http://x").searchParams.get("id");
          return json(res, 200, { count: q === null ? totalPosts : (posts.get(q) ?? 0) });
        }
        if (pathname === "/__test/reset" && req.method === "POST") {
          const q = new URL(req.url ?? "/", "http://x").searchParams.get("id");
          if (q === null) { posts.clear(); totalPosts = 0; } else posts.delete(q);
          return json(res, 200, { ok: true });
        }
        if (pathname === "/contact/") {
          if (req.method === "POST") return contactPost(req, res);
          if (req.method !== "GET" && req.method !== "HEAD") {
            res.writeHead(405, { allow: "GET, HEAD, POST", "content-type": "text/plain; charset=utf-8" });
            res.end("Method not allowed");
            return;
          }
        }
      }
      if (!(await handler(req, res))) {
        res.writeHead(405, { allow: "GET, HEAD", "content-type": "text/plain; charset=utf-8" });
        res.end("Method not allowed");
      }
    })().catch((err: unknown) => {
      if (!res.headersSent) res.writeHead(500, { "content-type": "text/plain" });
      res.end(String(err));
    });
  });
  server.listen(port, HOST, () => console.log(`serving ${dir} on http://${HOST}:${port}/`));
  return server;
}

for (const [port, dir] of dirs) start(port, dir, port === PORTS.form);
