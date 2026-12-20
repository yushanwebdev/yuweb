// File listing/reading and front matter (spec §7).
import { readdir, readFile, stat } from "node:fs/promises";
import { join } from "node:path";
import type { Validator } from "./schema.ts";

const byCodeUnit = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

export async function listFiles(
  dir: string,
  o: { extension?: string; recursive?: boolean } = {},
): Promise<readonly string[]> {
  const ext = o.extension === undefined ? undefined : o.extension.startsWith(".") ? o.extension : `.${o.extension}`;
  const out: string[] = [];
  const walk = async (rel: string): Promise<void> => {
    const entries = await readdir(rel === "" ? dir : join(dir, rel), { withFileTypes: true });
    for (const e of entries) {
      if (e.name.startsWith(".")) continue;
      const relPath = rel === "" ? e.name : `${rel}/${e.name}`;
      let isDir = e.isDirectory();
      let isFile = e.isFile();
      if (e.isSymbolicLink()) {
        const s = await stat(join(dir, relPath)).catch(() => undefined);
        isDir = s?.isDirectory() === true;
        isFile = s?.isFile() === true;
      }
      if (isDir) {
        if (o.recursive === true) await walk(relPath);
      } else if (isFile && (ext === undefined || e.name.endsWith(ext))) {
        out.push(relPath);
      }
    }
  };
  await walk("");
  return out.sort(byCodeUnit);
}

export function normalizeText(text: string): string {
  const noBom = text.startsWith("\uFEFF") ? text.slice(1) : text;
  return noBom.replace(/\r\n/g, "\n");
}

export async function readText(file: string): Promise<string> {
  return normalizeText(await readFile(file, "utf8"));
}

export function parseFrontMatter(
  text: string,
  source?: string,
): Readonly<{ data: Readonly<Record<string, string>>; body: string }> {
  const where = source === undefined ? "front matter" : `${source}: front matter`;
  const lines = normalizeText(text).split("\n");
  if (lines[0] !== "---") return { data: {}, body: normalizeText(text) };
  let close = -1;
  for (let i = 1; i < lines.length; i++) {
    if (lines[i] === "---") { close = i; break; }
  }
  if (close < 0) throw new Error(`${where}: missing closing "---"`);
  const data: Record<string, string> = {};
  for (let i = 1; i < close; i++) {
    const line = lines[i] ?? "";
    if (line.trim() === "") continue;
    const m = /^([a-zA-Z][a-zA-Z0-9_-]*):(.*)$/.exec(line);
    if (m === null) throw new Error(`${where}: malformed line ${i + 1}: ${JSON.stringify(line)}`);
    const key = m[1] ?? "";
    if (Object.hasOwn(data, key)) throw new Error(`${where}: duplicate key "${key}" (line ${i + 1})`);
    let value = (m[2] ?? "").trim();
    if (value.length >= 2 && value.startsWith('"') && value.endsWith('"')) value = value.slice(1, -1);
    data[key] = value;
  }
  return { data: Object.freeze(data), body: lines.slice(close + 1).join("\n") };
}

export async function loadJson<T>(file: string, validate: Validator<T>): Promise<T> {
  const text = await readText(file);
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch (err) {
    throw new Error(`${file}: invalid JSON: ${(err as Error).message}`);
  }
  try {
    return validate(parsed);
  } catch (err) {
    throw new Error(`${file}: ${(err as Error).message}`);
  }
}
