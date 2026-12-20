import { greet } from "./lib/util.js";

export const run = (name: string): string => greet(name);

export async function lazy(): Promise<string> {
  const m = await import("./lib/lazy.js");
  return m.late();
}
