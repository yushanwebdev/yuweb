import { dynamicPage, html } from "@yuweb/framework";
import { projectImage } from "../../lib/cards.ts";
import { loadProjects } from "../../lib/data.ts";
import { layout } from "../../lib/layout.ts";

export default dynamicPage({
  entries: async () => (await loadProjects()).map((p) => ({ params: { slug: p.slug }, data: p })),
  render: (ctx, p) =>
    layout(ctx, {
      title: p.title,
      description: p.summary,
      section: "projects",
      body: html`<article>
<h1>${p.title}</h1>
<p class="meta">${p.year} · ${p.tags.join(", ")}</p>
${projectImage(p, ctx, true)}
<p>${p.summary}</p>
${p.url === undefined ? null : html`<p><a href="${p.url}">Visit the project</a></p>`}
</article>
<p><a href="${ctx.href("/projects/")}">All projects</a></p>`,
    }),
});
