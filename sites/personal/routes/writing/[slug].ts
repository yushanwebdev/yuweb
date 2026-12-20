import { dynamicPage, html } from "@yuweb/framework";
import { loadPosts } from "../../lib/data.ts";
import { layout } from "../../lib/layout.ts";

export default dynamicPage({
  entries: async () => (await loadPosts()).map((p) => ({ params: { slug: p.slug }, data: p })),
  render: (ctx, p) =>
    layout(ctx, {
      title: p.title,
      description: p.summary,
      section: "writing",
      body: html`<article class="prose">
<h1>${p.title}</h1>
<p class="meta"><time datetime="${p.date}">${p.date}</time></p>
${p.body}
</article>
<p><a href="${ctx.href("/writing/")}">All writing</a></p>`,
    }),
});
