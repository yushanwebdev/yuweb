#!/usr/bin/env node
// yuweb command line (spec §12).
import { parseArgs } from "node:util";
import { resolve } from "node:path";
import { build } from "./build.ts";

const USAGE = `usage:
  yuweb build [siteDir=.] [--out <dir>] [--manifest <file>] [--debug]
  yuweb serve [dir=dist] [--port 4173]
  yuweb dev   [siteDir=.] [--port 4173]
`;

class UsageError extends Error {}

function parsePort(raw: string | undefined): number {
  if (raw === undefined) return 4173;
  if (!/^\d+$/.test(raw) || Number(raw) > 65535) throw new UsageError(`invalid --port ${JSON.stringify(raw)}`);
  return Number(raw);
}

export async function main(argv: readonly string[]): Promise<number> {
  let debug = argv.includes("--debug");
  try {
    let parsed;
    try {
      parsed = parseArgs({
        args: [...argv],
        allowPositionals: true,
        options: {
          out: { type: "string" },
          manifest: { type: "string" },
          port: { type: "string" },
          debug: { type: "boolean" },
          help: { type: "boolean", short: "h" },
        },
      });
    } catch (err) {
      throw new UsageError((err as Error).message);
    }
    debug = parsed.values.debug === true;
    const [command, ...rest] = parsed.positionals;
    if (parsed.values.help === true) { process.stdout.write(USAGE); return 0; }
    if (command === undefined) throw new UsageError("missing command");
    if (rest.length > 1) throw new UsageError(`unexpected argument ${JSON.stringify(rest[1])}`);
    const { out, manifest, port } = parsed.values;
    switch (command) {
      case "build": {
        if (port !== undefined) throw new UsageError("--port does not apply to build");
        const siteDir = resolve(rest[0] ?? ".");
        const result = await build({
          siteDir,
          ...(out === undefined ? {} : { outDir: out }),
          ...(manifest === undefined ? {} : { manifestPath: manifest }),
        });
        process.stdout.write(`built ${result.manifest.length} file(s), ${result.pages.length} page(s)\n`);
        return 0;
      }
      case "serve": {
        if (out !== undefined || manifest !== undefined) throw new UsageError("--out/--manifest only apply to build");
        const { serve } = await import("./serve.ts");
        const server = await serve({ rootDir: resolve(rest[0] ?? "dist"), port: parsePort(port) });
        process.stdout.write(`serving ${rest[0] ?? "dist"} at ${server.url}\n`);
        return await new Promise<number>(() => undefined);
      }
      case "dev": {
        if (out !== undefined || manifest !== undefined) throw new UsageError("--out/--manifest only apply to build");
        const { dev } = await import("./dev.ts");
        const running = await dev({ siteDir: resolve(rest[0] ?? "."), port: parsePort(port) });
        process.stdout.write(`dev server at ${running.url}\n`);
        return await new Promise<number>(() => undefined);
      }
      default:
        throw new UsageError(`unknown command ${JSON.stringify(command)}`);
    }
  } catch (err) {
    if (err instanceof UsageError) {
      process.stderr.write(`yuweb: ${err.message}\n${USAGE}`);
      return 2;
    }
    const e = err as Error;
    process.stderr.write(`yuweb: ${debug && e.stack !== undefined ? e.stack : e.message}\n`);
    return 1;
  }
}

if (import.meta.main) {
  process.exitCode = await main(process.argv.slice(2));
}
