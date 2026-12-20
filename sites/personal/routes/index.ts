import { html, page } from "@yuweb/framework";
import { projectCard, postItem } from "../lib/cards.ts";
import { loadPosts, loadProfile, loadProjects } from "../lib/data.ts";
import { layout } from "../lib/layout.ts";

export default page({
  render: async (ctx) => {
    const [profile, projects, posts] = await Promise.all([loadProfile(), loadProjects(), loadPosts()]);
    const featured = projects.filter((p) => p.featured);
    return layout(ctx, {
      title: `${profile.name} — personal site`,
      description: profile.tagline,
      section: "home",
      body: html`<section class="intro">
<img class="avatar" src="${ctx.href("/assets/profile.svg")}" alt="" width="240" height="240" fetchpriority="high">
<div>
<h1>${profile.name}</h1>
<p class="lead">${profile.tagline}</p>
<p>${profile.bio}</p>
<p><a href="${ctx.href("/contact/")}">Contact me</a></p>
</div>
</section>
<section aria-labelledby="featured">
<h2 id="featured">Featured projects</h2>
<div class="grid">
${featured.map((p) => projectCard(p, ctx, { level: 3, eager: false }))}
</div>
<p><a href="${ctx.href("/projects/")}">All projects</a></p>
</section>
<section aria-labelledby="recent">
<h2 id="recent">Recent writing</h2>
<ul class="list">
${posts.slice(0, 3).map((p) => postItem(p, ctx, 3))}
</ul>
<p><a href="${ctx.href("/writing/")}">All writing</a></p>
</section>
<section aria-labelledby="elsewhere">
<h2 id="elsewhere">Elsewhere</h2>
<ul>
${profile.links.map((l) => html`<li><a href="${l.url}">${l.label}</a></li>`)}
</ul>
</section>`,
    });
  },
});
