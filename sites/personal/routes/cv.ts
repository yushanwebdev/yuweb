import { html, page } from "@yuweb/framework";
import { loadCv, loadProfile } from "../lib/data.ts";
import { layout } from "../lib/layout.ts";

export default page({
  render: async (ctx) => {
    const [cv, profile] = await Promise.all([loadCv(), loadProfile()]);
    return layout(ctx, {
      title: "CV",
      description: `Résumé of ${profile.name}.`,
      section: "cv",
      body: html`<h1>${profile.name} — CV</h1>
<p>${cv.summary}</p>
<p><a href="mailto:${profile.email}">${profile.email}</a></p>
<section aria-labelledby="experience">
<h2 id="experience">Experience</h2>
${cv.experience.map((e) => html`<article class="job">
<h3>${e.role}, ${e.org}</h3>
<p class="meta">${e.start} – ${e.end}</p>
<ul>
${e.points.map((pt) => html`<li>${pt}</li>`)}
</ul>
</article>`)}
</section>
<section aria-labelledby="education">
<h2 id="education">Education</h2>
<ul>
${cv.education.map((e) => html`<li>${e.degree}, ${e.school} (${e.year})</li>`)}
</ul>
</section>
<section aria-labelledby="skills">
<h2 id="skills">Skills</h2>
<ul class="tags">
${cv.skills.map((s) => html`<li>${s}</li>`)}
</ul>
</section>
<section aria-labelledby="links">
<h2 id="links">Links</h2>
<ul>
${profile.links.map((l) => html`<li><a href="${l.url}">${l.label}</a></li>`)}
</ul>
</section>`,
    });
  },
});
