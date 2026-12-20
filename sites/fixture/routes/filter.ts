import { html, page } from "@yuweb/framework";
import { loadRecipes } from "../lib/data.ts";
import { layout } from "../lib/layout.ts";

// Filtering is pure CSS (radios + :has()). Without :has() support the rules are
// dropped and every item stays visible.
export default page({
  render: async (ctx) => {
    const recipes = await loadRecipes();
    return layout(ctx, {
      title: "Filter",
      description: "Filter recipes by kind.",
      body: html`<h1>Filter recipes</h1>
<div class="filter">
<fieldset>
<legend>Show</legend>
<input type="radio" name="kind" id="f-all" checked><label for="f-all">All</label>
<input type="radio" name="kind" id="f-veg"><label for="f-veg">Vegetarian</label>
<input type="radio" name="kind" id="f-meat"><label for="f-meat">Meat</label>
<input type="radio" name="kind" id="f-sweet"><label for="f-sweet">Sweet</label>
</fieldset>
<ul class="items">
${recipes.map((r) => html`<li data-kind="${r.kind}"><a href="${ctx.href(`/recipes/${r.slug}/`)}">${r.title}</a> (${r.kind})</li>`)}
</ul>
</div>`,
    });
  },
});
