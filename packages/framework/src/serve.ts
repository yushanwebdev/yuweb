// Static request handler and server (spec §12).
import { readFile, realpath, stat } from "node:fs/promises";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { extname, resolve, sep } from "node:path";

export type Handler = (req: IncomingMessage, res: ServerResponse) => Promise<boolean>;

const TYPES: Readonly<Record<string, string>> = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".xml": "application/xml; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".avif": "image/avif",
  ".gif": "image/gif",
  ".ico": "image/x-icon",
  ".txt": "text/plain; charset=utf-8",
  ".woff2": "font/woff2",
  ".pdf": "application/pdf",
};

export function contentTypeOf(file: string): string {
  return TYPES[extname(file).toLowerCase()] ?? "application/octet-stream";
}

function send(req: IncomingMessage, res: ServerResponse, status: number, type: string, body: Uint8Array | string, extra: Record<string, string> = {}): void {
  const bytes = typeof body === "string" ? Buffer.from(body) : body;
  res.writeHead(status, {
    "content-type": type,
    "content-length": String(bytes.byteLength),
    "cache-control": "no-cache",
    "x-content-type-options": "nosniff",
    ...extra,
  });
  res.end(req.method === "HEAD" ? undefined : bytes);
}

export function createStaticHandler(rootDir: string): Handler {
  const root = resolve(rootDir);
  const within = (p: string, base: string): boolean => p === base || p.startsWith(base.endsWith(sep) ? base : base + sep);

  const resolveFile = async (relSegments: readonly string[]): Promise<string | undefined> => {
    const abs = resolve(root, ...relSegments);
    if (!within(abs, root)) return undefined;
    try {
      const real = await realpath(abs);
      const realRoot = await realpath(root);
      return within(real, realRoot) ? real : undefined;
    } catch {
      return undefined;
    }
  };

  const notFound = async (req: IncomingMessage, res: ServerResponse): Promise<void> => {
    const page = await resolveFile(["404.html"]);
    if (page !== undefined && (await stat(page)).isFile()) {
      send(req, res, 404, TYPES[".html"] as string, await readFile(page));
    } else {
      send(req, res, 404, TYPES[".txt"] as string, "Not Found\n");
    }
  };

  return async (req, res) => {
    if (req.method !== "GET" && req.method !== "HEAD") return false;
    const rawUrl = req.url ?? "/";
    const m = /^([^?#]*)(\?[^#]*)?/.exec(rawUrl);
    const rawPath = m?.[1] ?? "/";
    const search = m?.[2] ?? "";
    if (!rawPath.startsWith("/")) { send(req, res, 400, TYPES[".txt"] as string, "Bad Request\n"); return true; }
    let decoded: string;
    try {
      decoded = decodeURIComponent(rawPath);
    } catch {
      send(req, res, 400, TYPES[".txt"] as string, "Bad Request\n");
      return true;
    }
    if (decoded.includes("\0") || decoded.includes("\\")) {
      send(req, res, 400, TYPES[".txt"] as string, "Bad Request\n");
      return true;
    }
    const segments = decoded.split("/").filter((s) => s !== "" && s !== ".");
    if (segments.includes("..")) {
      send(req, res, 403, TYPES[".txt"] as string, "Forbidden\n");
      return true;
    }
    const wantsDir = decoded.endsWith("/");
    const target = await resolveFile(segments);
    if (target === undefined) {
      const abs = resolve(root, ...segments);
      if (!within(abs, root)) send(req, res, 403, TYPES[".txt"] as string, "Forbidden\n");
      else await notFound(req, res);
      return true;
    }
    const info = await stat(target);
    if (info.isDirectory()) {
      if (!wantsDir) {
        const location = `/${rawPath.replace(/^\/+/, "")}/${search}`;
        send(req, res, 301, TYPES[".txt"] as string, "", { location });
        return true;
      }
      const index = await resolveFile([...segments, "index.html"]);
      if (index === undefined || !(await stat(index)).isFile()) { await notFound(req, res); return true; }
      send(req, res, 200, TYPES[".html"] as string, await readFile(index));
      return true;
    }
    if (wantsDir) { await notFound(req, res); return true; }
    send(req, res, 200, contentTypeOf(target), await readFile(target));
    return true;
  };
}

export type RunningServer = Readonly<{ port: number; host: string; url: string; close: () => Promise<void> }>;

export async function serve(o: Readonly<{ rootDir: string; port: number; host?: string }>): Promise<RunningServer> {
  const host = o.host ?? "127.0.0.1";
  const handler = createStaticHandler(o.rootDir);
  const server = createServer((req, res) => {
    handler(req, res).then((handled) => {
      if (!handled) {
        res.writeHead(405, { allow: "GET, HEAD", "content-type": "text/plain; charset=utf-8" });
        res.end("Method Not Allowed\n");
      }
    }, () => {
      if (!res.headersSent) res.writeHead(500, { "content-type": "text/plain; charset=utf-8" });
      res.end("Internal Server Error\n");
    });
  });
  await new Promise<void>((ok, bad) => {
    server.once("error", bad);
    server.listen(o.port, host, () => { server.off("error", bad); ok(); });
  });
  const address = server.address();
  const port = typeof address === "object" && address !== null ? address.port : o.port;
  return {
    port,
    host,
    url: `http://${host}:${port}/`,
    close: () => new Promise<void>((ok) => { server.closeAllConnections(); server.close(() => ok()); }),
  };
}

