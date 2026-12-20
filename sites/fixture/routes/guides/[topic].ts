import { dynamicPage, html } from "@yuweb/framework";
import { loadGuides } from "../../lib/data.ts";
import { layout } from "../../lib/layout.ts";

export default dynamicPage({
  entries: async () => (await loadGuides()).map((g) => ({ params: { topic: g.topic }, data: g })),
  render: (ctx, g) =>
    layout(ctx, {
      title: g.title,
      description: g.intro,
      body: html`<h1>${g.title}</h1>
<p>${g.intro}</p>
<ul>
${g.tips.map((t) => html`<li>${t}</li>`)}
</ul>
<p><a href="${ctx.href("/")}">Home</a></p>`,
    }),
});
