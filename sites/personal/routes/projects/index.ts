import { html, page } from "@yuweb/framework";
import { projectCard } from "../../lib/cards.ts";
import { loadProjects } from "../../lib/data.ts";
import { layout } from "../../lib/layout.ts";

export default page({
  render: async (ctx) => {
    const projects = await loadProjects();
    return layout(ctx, {
      title: "Projects",
      description: "Things I have built.",
      section: "projects",
      body: html`<h1>Projects</h1>
<div class="grid">
${projects.map((p, i) => projectCard(p, ctx, { level: 2, eager: i === 0 }))}
</div>`,
    });
  },
});
