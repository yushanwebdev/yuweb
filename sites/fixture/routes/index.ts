import { html, page } from "@yuweb/framework";
import { loadGuides, loadRecipes } from "../lib/data.ts";
import { layout } from "../lib/layout.ts";

export default page({
  render: async (ctx) => {
    const [recipes, guides] = await Promise.all([loadRecipes(), loadGuides()]);
    return layout(ctx, {
      title: "Home",
      description: "Recipes and kitchen guides.",
      body: html`<h1>Pantry Notes</h1>
<p>A small field guide to cooking at home.</p>
<h2>Recipes</h2>
<ul>
${recipes.slice(0, 3).map((r) => html`<li><a href="${ctx.href(`/recipes/${r.slug}/`)}">${r.title}</a></li>`)}
</ul>
<p><a href="${ctx.href("/recipes/")}">All recipes</a></p>
<h2>Guides</h2>
<ul>
${guides.map((g) => html`<li><a href="${ctx.href(`/guides/${g.topic}/`)}">${g.title}</a></li>`)}
</ul>`,
    });
  },
});
