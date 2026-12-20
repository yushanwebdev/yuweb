import { html, page } from "@yuweb/framework";
import { loadRecipes } from "../../lib/data.ts";
import { layout } from "../../lib/layout.ts";

export default page({
  render: async (ctx) => {
    const recipes = await loadRecipes();
    return layout(ctx, {
      title: "Recipes",
      description: "All recipes.",
      body: html`<h1>Recipes</h1>
<ul class="items">
${recipes.map((r) => html`<li><a href="${ctx.href(`/recipes/${r.slug}/`)}">${r.title}</a> — ${r.minutes} min. ${r.summary}</li>`)}
</ul>`,
    });
  },
});
