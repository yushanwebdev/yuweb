// Watch + rebuild (child process) + serve (spec §12). No live-reload script is injected.
import { spawn } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import { watch, type FSWatcher } from "node:fs";
import { tmpdir } from "node:os";
import { join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { serve } from "./serve.ts";

const cliPath = fileURLToPath(new URL("./cli.ts", import.meta.url));

function runBuild(siteDir: string, outDir: string): Promise<{ code: number; stderr: string }> {
  return new Promise((ok) => {
    const child = spawn(process.execPath, [cliPath, "build", siteDir, "--out", outDir], { stdio: ["ignore", "ignore", "pipe"] });
    let stderr = "";
    child.stderr.on("data", (d: Buffer) => { stderr += d.toString(); });
    child.on("error", (err) => ok({ code: 1, stderr: String(err) }));
    child.on("close", (code) => ok({ code: code ?? 1, stderr }));
  });
}

export function shouldIgnore(relPath: string): boolean {
  return relPath.split(sep).some((s) => s.startsWith(".") || s === "node_modules");
}

export async function dev(o: Readonly<{ siteDir: string; port: number; host?: string }>): Promise<Readonly<{ url: string; close: () => Promise<void> }>> {
  const siteDir = resolve(o.siteDir);
  const outDir = await mkdtemp(join(tmpdir(), "yuweb-dev-"));
  let running = false;
  let pending = false;
  let closed = false;
  let timer: NodeJS.Timeout | undefined;

  const rebuild = async (): Promise<void> => {
    if (running) { pending = true; return; }
    running = true;
    do {
      pending = false;
      const started = Date.now();
      const result = await runBuild(siteDir, outDir);
      if (result.code === 0) console.log(`rebuilt in ${Date.now() - started} ms`);
      else console.error(`build failed (still serving the last good output):\n${result.stderr.trimEnd()}`);
    } while (pending && !closed);
    running = false;
  };

  await rebuild();
  const server = await serve(o.host === undefined ? { rootDir: outDir, port: o.port } : { rootDir: outDir, port: o.port, host: o.host });
  let watcher: FSWatcher | undefined = watch(siteDir, { recursive: true }, (_event, filename) => {
    if (filename === null || shouldIgnore(filename)) return;
    const abs = resolve(siteDir, filename);
    if (relative(outDir, abs) === "" || !relative(outDir, abs).startsWith("..")) return;
    clearTimeout(timer);
    timer = setTimeout(() => { void rebuild(); }, 100);
  });
  return {
    url: server.url,
    close: async () => {
      closed = true;
      clearTimeout(timer);
      watcher?.close();
      watcher = undefined;
      await server.close();
      await rm(outDir, { recursive: true, force: true });
    },
  };
}
