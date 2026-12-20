import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm, symlink, writeFile } from "node:fs/promises";
import { request } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, describe, test } from "node:test";
import { contentTypeOf, serve, type RunningServer } from "../src/serve.ts";

let base: string;
let server: RunningServer;

type Reply = Readonly<{ status: number; headers: Record<string, string | string[] | undefined>; body: string }>;
function raw(method: string, path: string): Promise<Reply> {
  return new Promise((ok, bad) => {
    const req = request({ host: "127.0.0.1", port: server.port, method, path }, (res) => {
      const chunks: Buffer[] = [];
      res.on("data", (c: Buffer) => chunks.push(c));
      res.on("end", () => ok({ status: res.statusCode ?? 0, headers: res.headers, body: Buffer.concat(chunks).toString() }));
    });
    req.on("error", bad);
    req.end();
  });
}

before(async () => {
  base = await mkdtemp(join(tmpdir(), "yuweb-serve-"));
  const root = join(base, "root");
  await mkdir(join(root, "x"), { recursive: true });
  await mkdir(join(root, "empty"), { recursive: true });
  await writeFile(join(base, "secret.txt"), "TOP SECRET");
  await writeFile(join(root, "index.html"), "<p>home</p>");
  await writeFile(join(root, "x/index.html"), "<p>x</p>");
  await writeFile(join(root, "404.html"), "<p>custom 404</p>");
  await writeFile(join(root, "a.css"), "a{}");
  await writeFile(join(root, "m.mjs"), "export {}");
  await writeFile(join(root, "f.woff2"), "w");
  await writeFile(join(root, "we ird.txt"), "spaced");
  await symlink(join(base, "secret.txt"), join(root, "link.txt"));
  server = await serve({ rootDir: root, port: 0 });
});
after(async () => {
  await server.close();
  await rm(base, { recursive: true, force: true });
});

describe("static handler", () => {
  test("serves files with content-type and no-cache", async () => {
    const r = await raw("GET", "/a.css");
    assert.equal(r.status, 200);
    assert.equal(r.body, "a{}");
    assert.equal(r.headers["content-type"], "text/css; charset=utf-8");
    assert.equal(r.headers["cache-control"], "no-cache");
    assert.equal((await raw("GET", "/")).body, "<p>home</p>");
    assert.equal((await raw("GET", "/x/")).body, "<p>x</p>");
    assert.equal((await raw("GET", "/m.mjs")).headers["content-type"], "text/javascript; charset=utf-8");
    assert.equal((await raw("GET", "/f.woff2")).headers["content-type"], "font/woff2");
    assert.equal((await raw("GET", "/we%20ird.txt")).body, "spaced");
    assert.equal((await raw("GET", "/a.css?v=1")).status, 200);
  });
  test("content types table", () => {
    const want: Record<string, string> = {
      "a.html": "text/html; charset=utf-8", "a.css": "text/css; charset=utf-8", "a.js": "text/javascript; charset=utf-8",
      "a.mjs": "text/javascript; charset=utf-8", "a.json": "application/json; charset=utf-8", "a.xml": "application/xml; charset=utf-8",
      "a.svg": "image/svg+xml", "a.png": "image/png", "a.jpg": "image/jpeg", "a.jpeg": "image/jpeg", "a.webp": "image/webp",
      "a.avif": "image/avif", "a.gif": "image/gif", "a.ico": "image/x-icon", "a.txt": "text/plain; charset=utf-8",
      "a.woff2": "font/woff2", "a.pdf": "application/pdf", "a.zzz": "application/octet-stream", "A.HTML": "text/html; charset=utf-8",
    };
    for (const [file, type] of Object.entries(want)) assert.equal(contentTypeOf(file), type, file);
  });
  test("/x -> 301 /x/ and keeps the query", async () => {
    const r = await raw("GET", "/x");
    assert.equal(r.status, 301);
    assert.equal(r.headers["location"], "/x/");
    assert.equal((await raw("GET", "/x?a=1")).headers["location"], "/x/?a=1");
  });
  test("redirect never becomes a protocol-relative URL", async () => {
    const r = await raw("GET", "//x");
    assert.equal(r.status, 301);
    assert.equal(r.headers["location"], "/x/");
  });
  test("missing files return 404.html with status 404; HEAD has no body", async () => {
    const r = await raw("GET", "/nope");
    assert.equal(r.status, 404);
    assert.equal(r.body, "<p>custom 404</p>");
    assert.equal((await raw("GET", "/nope/")).status, 404);
    assert.equal((await raw("GET", "/empty/")).status, 404);
    const h = await raw("HEAD", "/a.css");
    assert.equal(h.status, 200);
    assert.equal(h.body, "");
    assert.equal(h.headers["content-length"], "3");
    const h404 = await raw("HEAD", "/nope");
    assert.equal(h404.status, 404);
    assert.equal(h404.body, "");
  });
  test("other methods are not handled", async () => {
    assert.equal((await raw("POST", "/")).status, 405);
  });
  const attacks = [
    "/../secret.txt", "/%2e%2e/secret.txt", "/%2E%2E/secret.txt", "/x/../../secret.txt", "/x/%2e%2e/%2e%2e/secret.txt",
    "/..%2fsecret.txt", "/%2e%2e%2fsecret.txt", "/..%5csecret.txt", "/x%5c..%5c..%5csecret.txt", "/%5c..%5csecret.txt", "/%00", "/a.css%00.png",
    "/%", "/%zz",
  ];
  for (const path of attacks) {
    test(`refuses ${path}`, async () => {
      const r = await raw("GET", path);
      assert.ok(r.status === 400 || r.status === 403, `${path} -> ${r.status}`);
      assert.ok(!r.body.includes("TOP SECRET"));
    });
  }
  test("a symlink pointing outside the root is not followed", async () => {
    const r = await raw("GET", "/link.txt");
    assert.equal(r.status, 404);
    assert.ok(!r.body.includes("TOP SECRET"));
  });
});
