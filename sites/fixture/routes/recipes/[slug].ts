import { dynamicPage, html } from "@yuweb/framework";
import { loadRecipes } from "../../lib/data.ts";
import { layout } from "../../lib/layout.ts";

export default dynamicPage({
  entries: async () => (await loadRecipes()).map((r) => ({ params: { slug: r.slug }, data: r })),
  render: (ctx, r) =>
    layout(ctx, {
      title: r.title,
      description: r.summary,
      body: html`<h1>${r.title}</h1>
<p>${r.summary} (${r.minutes} minutes)</p>
<h2>Ingredients</h2>
<ul>
${r.ingredients.map((i) => html`<li>${i}</li>`)}
</ul>
<h2>Method</h2>
<ol>
${r.steps.map((s) => html`<li>${s}</li>`)}
</ol>
<p><a href="${ctx.href("/recipes/")}">All recipes</a></p>`,
    }),
});
