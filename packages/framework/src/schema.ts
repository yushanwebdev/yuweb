// Tiny validators for external data (spec §6).
import { safeUrl } from "./html.ts";

export type Validator<T> = (value: unknown, path?: string) => T;
export type Infer<V> = V extends Validator<infer T> ? T : never;

function fail(path: string | undefined, message: string): never {
  throw new Error(`${path ?? "value"}: ${message}`);
}

function describe(value: unknown): string {
  if (value === null) return "null";
  if (Array.isArray(value)) return "an array";
  if (value === undefined) return "undefined";
  return `a ${typeof value}`;
}

export function string(o: { minLength?: number; maxLength?: number; pattern?: RegExp } = {}): Validator<string> {
  return (value, path) => {
    if (typeof value !== "string") return fail(path, `expected a string, got ${describe(value)}`);
    if (o.minLength !== undefined && value.length < o.minLength) return fail(path, `must be at least ${o.minLength} character(s) long`);
    if (o.maxLength !== undefined && value.length > o.maxLength) return fail(path, `must be at most ${o.maxLength} character(s) long`);
    if (o.pattern !== undefined) {
      const re = new RegExp(o.pattern.source, o.pattern.flags.replace(/[gy]/g, ""));
      if (!re.test(value)) return fail(path, `does not match ${String(o.pattern)}`);
    }
    return value;
  };
}

export function number(o: { integer?: boolean; min?: number; max?: number } = {}): Validator<number> {
  return (value, path) => {
    if (typeof value !== "number" || !Number.isFinite(value)) return fail(path, `expected a finite number, got ${describe(value)}`);
    if (o.integer === true && !Number.isInteger(value)) return fail(path, "must be an integer");
    if (o.min !== undefined && value < o.min) return fail(path, `must be >= ${o.min}`);
    if (o.max !== undefined && value > o.max) return fail(path, `must be <= ${o.max}`);
    return value;
  };
}

export function boolean(): Validator<boolean> {
  return (value, path) => (typeof value === "boolean" ? value : fail(path, `expected a boolean, got ${describe(value)}`));
}

export function isoDate(): Validator<string> {
  return (value, path) => {
    if (typeof value !== "string") return fail(path, `expected a date string, got ${describe(value)}`);
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
    if (m === null) return fail(path, "expected a date in YYYY-MM-DD form");
    const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
    const date = new Date(Date.UTC(y, mo - 1, d));
    if (date.getUTCFullYear() !== y || date.getUTCMonth() !== mo - 1 || date.getUTCDate() !== d || y < 1) {
      return fail(path, "is not a real calendar date");
    }
    return value;
  };
}

export function url(o: { allowRelative?: boolean } = {}): Validator<string> {
  return (value, path) => {
    if (typeof value !== "string") return fail(path, `expected a URL string, got ${describe(value)}`);
    if (/^https?:\/\//i.test(value)) {
      try { new URL(value); } catch { return fail(path, "is not a valid URL"); }
    } else if (o.allowRelative === true) {
      // eslint-disable-next-line no-control-regex
      if (value === "" || /[\u0000-\u0020\u007f]/.test(value)) return fail(path, "is not a valid relative URL");
      if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(value)) return fail(path, "must be an http(s) URL or a relative URL");
    } else {
      return fail(path, "must be an absolute http(s) URL");
    }
    try { safeUrl(value); } catch (e) { return fail(path, (e as Error).message); }
    return value;
  };
}

export function slug(): Validator<string> {
  return string({ pattern: /^[a-z0-9]+(?:-[a-z0-9]+)*$/ });
}

export function literal<const T extends readonly (string | number | boolean)[]>(...values: T): Validator<T[number]> {
  return (value, path) => {
    if ((values as readonly unknown[]).includes(value)) return value as T[number];
    return fail(path, `expected one of ${values.map((v) => JSON.stringify(v)).join(", ")}`);
  };
}

export function optional<T>(v: Validator<T>): Validator<T | undefined> {
  return (value, path) => (value === undefined ? undefined : v(value, path));
}

export function array<T>(v: Validator<T>, o: { minLength?: number; maxLength?: number } = {}): Validator<readonly T[]> {
  return (value, path) => {
    if (!Array.isArray(value)) return fail(path, `expected an array, got ${describe(value)}`);
    if (o.minLength !== undefined && value.length < o.minLength) return fail(path, `must have at least ${o.minLength} item(s)`);
    if (o.maxLength !== undefined && value.length > o.maxLength) return fail(path, `must have at most ${o.maxLength} item(s)`);
    const out: T[] = [];
    for (let i = 0; i < value.length; i++) out.push(v(value[i], `${path ?? ""}[${i}]`));
    return Object.freeze(out);
  };
}

export function object<S extends Record<string, Validator<unknown>>>(
  shape: S,
): Validator<Readonly<{ [K in keyof S]: Infer<S[K]> }>> {
  return (value, path) => {
    if (typeof value !== "object" || value === null || Array.isArray(value)) {
      return fail(path, `expected an object, got ${describe(value)}`);
    }
    const proto: unknown = Object.getPrototypeOf(value);
    if (proto !== Object.prototype && proto !== null) return fail(path, "expected a plain object");
    const input = value as Record<string, unknown>;
    for (const key of Object.keys(input)) {
      if (!Object.hasOwn(shape, key)) return fail(path === undefined ? key : `${path}.${key}`, "unexpected key");
    }
    const out: Record<string, unknown> = {};
    for (const key of Object.keys(shape)) {
      const validate = shape[key] as Validator<unknown>;
      const raw = Object.hasOwn(input, key) ? input[key] : undefined;
      const result = validate(raw, path === undefined || path === "" ? key : `${path}.${key}`);
      if (result !== undefined) out[key] = result;
    }
    return Object.freeze(out) as Readonly<{ [K in keyof S]: Infer<S[K]> }>;
  };
}
