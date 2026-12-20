// RSS and sitemap generation (spec §8). Never reads the clock.
import { escapeXml } from "./xml.ts";
import { validateOrigin, validateRoute } from "./routes.ts";
import { isoDate } from "./schema.ts";

const byCodeUnit = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);
const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as const;
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"] as const;

function rfc822(date: string): string {
  const [y, m, d] = date.split("-").map(Number) as [number, number, number];
  const t = new Date(Date.UTC(y, m - 1, d));
  const dd = String(d).padStart(2, "0");
  return `${DAYS[t.getUTCDay()]}, ${dd} ${MONTHS[m - 1]} ${String(y).padStart(4, "0")} 00:00:00 GMT`;
}

export function rss(o: Readonly<{
  title: string; description: string; origin: string; feedRoute: string; homeRoute: string; lang: string;
  items: readonly Readonly<{ title: string; route: string; date: string; summary: string }>[];
}>): string {
  validateOrigin(o.origin);
  validateRoute(o.feedRoute);
  validateRoute(o.homeRoute);
  const check = isoDate();
  const items = o.items.map((item, i) => {
    validateRoute(item.route);
    check(item.date, `items[${i}].date`);
    return item;
  }).sort((a, b) => byCodeUnit(b.date, a.date) || byCodeUnit(a.route, b.route));
  const lines: string[] = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">',
    "<channel>",
    `<title>${escapeXml(o.title)}</title>`,
    `<link>${escapeXml(o.origin + o.homeRoute)}</link>`,
    `<description>${escapeXml(o.description)}</description>`,
    `<language>${escapeXml(o.lang)}</language>`,
  ];
  const newest = items[0];
  if (newest !== undefined) lines.push(`<lastBuildDate>${rfc822(newest.date)}</lastBuildDate>`);
  lines.push(`<atom:link href="${escapeXml(o.origin + o.feedRoute)}" rel="self" type="application/rss+xml"/>`);
  for (const item of items) {
    const link = escapeXml(o.origin + item.route);
    lines.push(
      "<item>",
      `<title>${escapeXml(item.title)}</title>`,
      `<link>${link}</link>`,
      `<guid isPermaLink="true">${link}</guid>`,
      `<pubDate>${rfc822(item.date)}</pubDate>`,
      `<description>${escapeXml(item.summary)}</description>`,
      "</item>",
    );
  }
  lines.push("</channel>", "</rss>");
  return `${lines.join("\n")}\n`;
}

export function sitemap(o: Readonly<{ origin: string; routes: readonly string[] }>): string {
  validateOrigin(o.origin);
  for (const r of o.routes) validateRoute(r);
  const routes = [...new Set(o.routes)].sort(byCodeUnit);
  const lines = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ...routes.map((r) => `<url><loc>${escapeXml(o.origin + r)}</loc></url>`),
    "</urlset>",
  ];
  return `${lines.join("\n")}\n`;
}
