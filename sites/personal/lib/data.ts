import { marked } from "marked";
import { trusted, type Html } from "@yuweb/framework";
import {
  array, boolean, isoDate, number, object, optional, parseFrontMatter, slug, string, url,
  listFiles, loadJson, readText,
  type Infer,
} from "@yuweb/framework";

const contentDir = new URL("../content/", import.meta.url).pathname;

const profileShape = object({
  name: string({ minLength: 1 }),
  tagline: string(),
  bio: string(),
  email: string({ pattern: /^[^\s@]+@[^\s@]+\.[^\s@]+$/ }),
  links: array(object({ label: string({ minLength: 1 }), url: url() })),
});
const projectShape = object({
  slug: slug(),
  title: string({ minLength: 1 }),
  summary: string(),
  year: number({ integer: true, min: 1990, max: 2100 }),
  tags: array(string({ minLength: 1 })),
  featured: boolean(),
  url: optional(url()),
  image: url({ allowRelative: true }),
});
const cvShape = object({
  summary: string(),
  experience: array(object({
    role: string(), org: string(), start: string(), end: string(), points: array(string()),
  })),
  education: array(object({ degree: string(), school: string(), year: string() })),
  skills: array(string()),
});
const frontMatterShape = object({ title: string({ minLength: 1 }), date: isoDate(), summary: string() });

export type Profile = Infer<typeof profileShape>;
export type Project = Infer<typeof projectShape>;
export type Cv = Infer<typeof cvShape>;
export type Post = Readonly<{ slug: string; title: string; date: string; summary: string; body: Html }>;

export const loadProfile = (): Promise<Profile> => loadJson(`${contentDir}profile.json`, profileShape);
export const loadCv = (): Promise<Cv> => loadJson(`${contentDir}cv.json`, cvShape);

export async function loadProjects(): Promise<readonly Project[]> {
  const projects = await loadJson(`${contentDir}projects.json`, array(projectShape));
  const seen = new Set<string>();
  for (const p of projects) {
    if (seen.has(p.slug)) throw new Error(`projects.json: duplicate slug "${p.slug}"`);
    seen.add(p.slug);
  }
  return projects;
}

/** Posts, newest first (date desc, then slug). */
export async function loadPosts(): Promise<readonly Post[]> {
  const files = await listFiles(`${contentDir}posts`, { extension: ".md" });
  const posts: Post[] = [];
  for (const file of files) {
    const source = `content/posts/${file}`;
    const { data, body } = parseFrontMatter(await readText(`${contentDir}posts/${file}`), source);
    const meta = frontMatterShape(data, source);
    // trusted() is used ONLY here: the Markdown is authored by the site owner in
    // content/posts, never taken from a request or any third party, so its HTML
    // output (including any raw HTML the owner writes) is deliberately inserted
    // unescaped. Every other value on every page goes through html`` escaping.
    posts.push({ slug: file.replace(/\.md$/, ""), ...meta, body: trusted(marked.parse(body, { async: false })) });
  }
  return posts.sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : a.slug < b.slug ? -1 : 1));
}
