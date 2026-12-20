import { html, type Html, type PageContext } from "@yuweb/framework";
import type { Post, Project } from "./data.ts";

export function projectImage(p: Project, ctx: PageContext, eager: boolean): Html {
  return eager
    ? html`<img src="${ctx.href(p.image)}" alt="" width="640" height="360" fetchpriority="high">`
    : html`<img src="${ctx.href(p.image)}" alt="" width="640" height="360" loading="lazy" decoding="async">`;
}

/** A project card. `level` is the heading level (2 on /projects/, 3 on the home page). */
export function projectCard(p: Project, ctx: PageContext, o: Readonly<{ level: 2 | 3; eager: boolean }>): Html {
  const link = html`<a href="${ctx.href(`/projects/${p.slug}/`)}">${p.title}</a>`;
  return html`<div class="card-host"><article class="card" id="project-${p.slug}">
${projectImage(p, ctx, o.eager)}
<div class="card-body">
${o.level === 2 ? html`<h2>${link}</h2>` : html`<h3>${link}</h3>`}
<p>${p.summary}</p>
<p class="meta">${p.year} · ${p.tags.join(", ")}</p>
</div>
</article></div>`;
}

export function postItem(p: Post, ctx: PageContext, level: 2 | 3): Html {
  const link = html`<a href="${ctx.href(`/writing/${p.slug}/`)}">${p.title}</a>`;
  return html`<li>
${level === 2 ? html`<h2>${link}</h2>` : html`<h3>${link}</h3>`}
<p class="meta"><time datetime="${p.date}">${p.date}</time></p>
<p>${p.summary}</p>
</li>`;
}
