// Tagged-template HTML with context-aware escaping (spec §2).

// Module-private symbols (not Symbol.for): only this module can create Html/Attrs,
// so markup cannot be forged by building an object with a registered symbol.
const htmlBrand: unique symbol = Symbol("yuweb.html") as never;
const attrsBrand: unique symbol = Symbol("yuweb.attrs") as never;

export type Html = { readonly [K in typeof htmlBrand]: string };
export type Attrs = { readonly [K in typeof attrsBrand]: string };
export type AttrValue = string | number | boolean | null | undefined;

const URL_ATTRS: ReadonlySet<string> = new Set([
  "href", "src", "action", "formaction", "cite", "poster", "data", "background", "ping", "xlink:href", "manifest",
]);
const ALLOWED_SCHEMES: ReadonlySet<string> = new Set(["http", "https", "mailto", "tel"]);

function makeHtml(markup: string): Html {
  return Object.freeze({ [htmlBrand]: markup });
}

function makeAttrs(serialized: string): Attrs {
  return Object.freeze({ [attrsBrand]: serialized });
}

export function isHtml(value: unknown): value is Html {
  return typeof value === "object" && value !== null && htmlBrand in value;
}

function isAttrs(value: unknown): value is Attrs {
  return typeof value === "object" && value !== null && attrsBrand in value;
}

export function trusted(markup: string): Html {
  if (typeof markup !== "string") throw new TypeError("trusted(): markup must be a string");
  return makeHtml(markup);
}

export function renderToString(value: Html): string {
  if (!isHtml(value)) throw new TypeError("renderToString(): value is not Html");
  return value[htmlBrand];
}

const ESCAPES: Readonly<Record<string, string>> = {
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
};

export function escapeText(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ESCAPES[c] ?? c);
}

export function escapeAttr(s: string): string {
  return escapeText(s);
}

function show(s: string): string {
  const t = s.length > 60 ? `${s.slice(0, 60)}…` : s;
  return JSON.stringify(t);
}

export function safeUrl(url: string): string {
  if (typeof url !== "string") throw new TypeError("safeUrl(): url must be a string");
  // Scheme detection only: browsers ignore tabs/newlines/controls inside the scheme.
  // eslint-disable-next-line no-control-regex
  const stripped = url.replace(/[\u0000-\u0020\u007f]/g, "");
  const m = /^([a-zA-Z][a-zA-Z0-9+.-]*):/.exec(stripped);
  if (m !== null && !ALLOWED_SCHEMES.has((m[1] ?? "").toLowerCase())) {
    throw new TypeError(`unsafe URL scheme "${(m[1] ?? "").toLowerCase()}:" in ${show(url)}`);
  }
  return url;
}

// Browsers decode character references in attribute values before parsing the
// URL, so static template text like `&#106;avascript:` must be decoded for the
// scheme check. Interpolated values are escaped (`&` -> `&amp;`) and are never
// decoded by the browser, so they are checked as written.
const NAMED_REFS: Readonly<Record<string, string>> = {
  amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", colon: ":", tab: "\t", newline: "\n", sol: "/", num: "#",
};
function decodeRefs(value: string): string {
  return value.replace(/&(#[xX][0-9a-fA-F]+|#[0-9]+|[a-zA-Z]+);?/g, (whole, ref: string) => {
    if (ref.startsWith("#")) {
      const code = ref[1] === "x" || ref[1] === "X" ? Number.parseInt(ref.slice(2), 16) : Number.parseInt(ref.slice(1), 10);
      return Number.isFinite(code) && code >= 0 && code <= 0x10ffff ? String.fromCodePoint(code) : whole;
    }
    return NAMED_REFS[ref.toLowerCase()] ?? whole;
  });
}

function templateUrlCheck(lowerName: string, value: string): void {
  const decoded = decodeRefs(value);
  if (lowerName === "srcset") checkSrcset(decoded);
  else safeUrl(decoded);
}

function checkSrcset(value: string): void {
  for (const piece of value.split(",")) {
    const token = piece.trim().split(/\s+/)[0] ?? "";
    if (token !== "") safeUrl(token);
  }
}

function checkAttrName(name: string, where: string): void {
  const lower = name.toLowerCase();
  if (lower.startsWith("on")) {
    throw new TypeError(`${where}: inline event handler attribute "${name}" is not allowed`);
  }
}

function checkUrlish(lowerName: string, value: string): void {
  if (URL_ATTRS.has(lowerName)) safeUrl(value);
  else if (lowerName === "srcset") checkSrcset(value);
}

// ---------------------------------------------------------------------------
// Template parsing

type Ctx =
  | { readonly kind: "text" }
  | { readonly kind: "tag" }
  | {
    readonly kind: "attr";
    readonly name: string;
    readonly urlish: boolean;
    readonly first: boolean;
    /** static text since the value start / previous interpolation */
    readonly valueText: string;
    /** static text between the last interpolation and the closing quote (last interpolation only) */
    tail: string;
  };

type Parsed = Readonly<{ strings: readonly string[]; contexts: readonly Ctx[] }>;

const cache: WeakMap<TemplateStringsArray, Parsed> = new WeakMap();

type State =
  | "text" | "lt" | "tagname" | "endtagname" | "tag" | "attrname" | "afterattrname"
  | "beforevalue" | "dq" | "sq" | "unq" | "comment" | "rawtext" | "decl" | "endtag";

const isSpace = (c: string): boolean => c === " " || c === "\t" || c === "\n" || c === "\r" || c === "\f";
const isAlpha = (c: string): boolean => /[A-Za-z]/.test(c);

function describe(state: State, rawTag: string): string {
  switch (state) {
    case "lt": case "tagname": case "endtagname": return "a tag name";
    case "attrname": return "an attribute name";
    case "beforevalue": case "unq": return "an unquoted attribute value";
    case "comment": return "an HTML comment";
    case "rawtext": return `<${rawTag}> content`;
    case "decl": case "endtag": return "a declaration or end tag";
    default: return state;
  }
}

function parseTemplate(strings: readonly string[]): Parsed {
  const joined = strings.join("");
  const bounds: number[] = [];
  let acc = 0;
  for (let i = 0; i < strings.length - 1; i++) {
    acc += (strings[i] ?? "").length;
    bounds.push(acc);
  }
  const contexts: Ctx[] = [];
  let next = 0;
  let state: State = "text";
  let tagName = "";
  let attrName = "";
  let rawTag = "";
  let valueStart = 0;
  let segStart = 0;
  let valueCtxs = 0;
  let lastAttrCtx: (Ctx & { kind: "attr" }) | undefined;
  let quote = "";

  const closeName = (): void => {
    checkAttrName(attrName, "template");
  };
  const startValue = (p: number, q: string): void => {
    quote = q;
    valueStart = p;
    segStart = p;
    valueCtxs = 0;
    lastAttrCtx = undefined;
  };
  const endValue = (q: number): void => {
    const lower = attrName.toLowerCase();
    if (lastAttrCtx !== undefined) {
      lastAttrCtx.tail = joined.slice(segStart, q);
    } else {
      if (URL_ATTRS.has(lower) || lower === "srcset") templateUrlCheck(lower, joined.slice(valueStart, q));
    }
  };

  for (let p = 0; p <= joined.length; p++) {
    while (next < bounds.length && bounds[next] === p) {
      switch (state) {
        case "text": contexts.push({ kind: "text" }); break;
        case "tag": case "afterattrname": case "tagname": contexts.push({ kind: "tag" }); break;
        case "dq": case "sq": {
          const lower = attrName.toLowerCase();
          if (lower === "style" || lower === "srcdoc") {
            throw new TypeError(`template: interpolation into the "${lower}" attribute is not allowed`);
          }
          const ctx: Ctx & { kind: "attr" } = {
            kind: "attr",
            name: lower,
            urlish: URL_ATTRS.has(lower) || lower === "srcset",
            first: valueCtxs === 0,
            valueText: joined.slice(segStart, p),
            tail: "",
          };
          contexts.push(ctx);
          lastAttrCtx = ctx;
          valueCtxs++;
          segStart = p;
          break;
        }
        default:
          throw new TypeError(`template: interpolation is not allowed in ${describe(state, rawTag)}`);
      }
      next++;
    }
    if (p === joined.length) break;
    const c = joined.charAt(p);
    switch (state) {
      case "text":
        if (c === "<") state = "lt";
        break;
      case "lt":
        if (isAlpha(c)) { tagName = c; state = "tagname"; }
        else if (c === "/") state = "endtagname";
        else if (c === "!") {
          state = joined.startsWith("--", p + 1) ? "comment" : "decl";
          if (state === "comment") p += 2;
        } else if (c === "?") state = "decl";
        else state = c === "<" ? "lt" : "text";
        break;
      case "endtagname":
        state = isAlpha(c) ? "endtag" : c === ">" ? "text" : "decl";
        break;
      case "endtag":
        if (c === ">") state = "text";
        break;
      case "tagname":
        if (isSpace(c) || c === "/") state = "tag";
        else if (c === ">") state = bodyState(tagName);
        else tagName += c;
        break;
      case "tag":
        if (c === ">") state = bodyState(tagName);
        else if (isSpace(c) || c === "/") { /* stay */ }
        else { attrName = c; state = "attrname"; }
        break;
      case "attrname":
        if (c === "=") { closeName(); state = "beforevalue"; }
        else if (isSpace(c)) { closeName(); state = "afterattrname"; }
        else if (c === ">") { closeName(); state = bodyState(tagName); }
        else if (c === "/") { closeName(); state = "tag"; }
        else attrName += c;
        break;
      case "afterattrname":
        if (c === "=") state = "beforevalue";
        else if (c === ">") state = bodyState(tagName);
        else if (isSpace(c) || c === "/") { /* stay */ }
        else { attrName = c; state = "attrname"; }
        break;
      case "beforevalue":
        if (c === '"') { state = "dq"; startValue(p + 1, c); }
        else if (c === "'") { state = "sq"; startValue(p + 1, c); }
        else if (isSpace(c)) { /* stay */ }
        else if (c === ">") state = bodyState(tagName);
        else { state = "unq"; valueStart = p; }
        break;
      case "unq":
        if (isSpace(c) || c === ">") {
          const lowerName = attrName.toLowerCase();
          if (URL_ATTRS.has(lowerName) || lowerName === "srcset") templateUrlCheck(lowerName, joined.slice(valueStart, p));
          state = c === ">" ? bodyState(tagName) : "tag";
        }
        break;
      case "dq":
      case "sq":
        if (c === quote) { endValue(p); state = "tag"; }
        break;
      case "comment":
        if (c === "-" && joined.startsWith("->", p + 1)) { state = "text"; p += 2; }
        break;
      case "decl":
        if (c === ">") state = "text";
        break;
      case "rawtext":
        if (c === "<" && joined.slice(p + 2, p + 2 + rawTag.length).toLowerCase() === rawTag
          && joined.charAt(p + 1) === "/") {
          state = "endtag";
          p += 1 + rawTag.length;
        }
        break;
    }
  }

  return { strings, contexts };

  function bodyState(name: string): State {
    const lower = name.toLowerCase();
    if (lower === "script" || lower === "style") { rawTag = lower; return "rawtext"; }
    return "text";
  }
}

// ---------------------------------------------------------------------------
// Rendering

function ctxLabel(ctx: Ctx): string {
  return ctx.kind === "attr" ? `attribute "${ctx.name}"` : ctx.kind === "tag" ? "tag attribute list" : "text";
}

function describeValue(v: unknown): string {
  if (v === null) return "null";
  if (Array.isArray(v)) return "array";
  return typeof v;
}

function renderText(value: unknown): string {
  if (value === null || value === undefined || value === false) return "";
  if (typeof value === "string") return escapeText(value);
  if (typeof value === "number") {
    if (!Number.isFinite(value)) throw new TypeError(`html: non-finite number ${String(value)} in text`);
    return String(value);
  }
  if (typeof value === "bigint") return String(value);
  if (isHtml(value)) return value[htmlBrand];
  if (typeof value === "object" && Symbol.iterator in value) {
    let out = "";
    for (const item of value as Iterable<unknown>) out += renderText(item);
    return out;
  }
  throw new TypeError(`html: a ${describeValue(value)} value cannot be interpolated into text`);
}

export function html(strings: TemplateStringsArray, ...values: readonly unknown[]): Html {
  let parsed = cache.get(strings);
  if (parsed === undefined) {
    parsed = parseTemplate(strings);
    cache.set(strings, parsed);
  }
  const { contexts } = parsed;
  let out = strings[0] ?? "";
  let urlAcc = "";
  for (let i = 0; i < values.length; i++) {
    const ctx = contexts[i];
    const value = values[i];
    if (ctx === undefined) throw new TypeError("html: template/value count mismatch");
    switch (ctx.kind) {
      case "text":
        out += renderText(value);
        break;
      case "tag":
        if (value === null || value === undefined) break;
        if (!isAttrs(value)) {
          throw new TypeError(`html: a ${describeValue(value)} value cannot be interpolated into a tag; use attrs()`);
        }
        out += value[attrsBrand];
        break;
      case "attr": {
        let s: string;
        if (typeof value === "string") s = value;
        else if (typeof value === "number" && Number.isFinite(value)) s = String(value);
        else {
          throw new TypeError(
            `html: a ${describeValue(value)} value cannot be interpolated into ${ctxLabel(ctx)}`,
          );
        }
        if (ctx.urlish) {
          // Decode character references in the static (developer-written) parts only:
          // interpolated values are escaped, so the browser never decodes them.
          urlAcc = (ctx.first ? "" : urlAcc) + decodeRefs(ctx.valueText) + s;
          const check = urlAcc + decodeRefs(ctx.tail);
          if (ctx.name === "srcset") checkSrcset(check);
          else safeUrl(check);
        }
        out += escapeAttr(s);
        break;
      }
    }
    out += strings[i + 1] ?? "";
  }
  return makeHtml(out);
}

export function attrs(record: Readonly<Record<string, AttrValue>>): Attrs {
  let out = "";
  for (const [name, value] of Object.entries(record)) {
    if (!/^[a-zA-Z_:][-a-zA-Z0-9_:.]*$/.test(name)) {
      throw new TypeError(`attrs(): invalid attribute name ${show(name)}`);
    }
    const lower = name.toLowerCase();
    if (lower.startsWith("on")) throw new TypeError(`attrs(): inline event handler attribute "${name}" is not allowed`);
    if (lower === "srcdoc" || lower === "style") {
      throw new TypeError(`attrs(): the "${lower}" attribute is not allowed`);
    }
    const aria = lower.startsWith("aria-");
    if (value === null || value === undefined) continue;
    if (typeof value === "boolean") {
      if (aria) out += ` ${name}="${value ? "true" : "false"}"`;
      else if (value) out += ` ${name}`;
      continue;
    }
    if (typeof value === "number") {
      if (!Number.isFinite(value)) throw new TypeError(`attrs(): attribute "${name}" has a non-finite number`);
      out += ` ${name}="${String(value)}"`;
      continue;
    }
    if (typeof value !== "string") {
      throw new TypeError(`attrs(): attribute "${name}" has an unsupported ${describeValue(value)} value`);
    }
    checkUrlish(lower, value);
    out += ` ${name}="${escapeAttr(value)}"`;
  }
  return makeAttrs(out);
}
