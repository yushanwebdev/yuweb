import { file } from "@yuweb/framework";
import { rss } from "@yuweb/framework";
import { loadPosts, loadProfile } from "../lib/data.ts";

export default file({
  render: async (ctx) => {
    const origin = ctx.site.origin;
    if (origin === undefined) return null;
    const [posts, profile] = await Promise.all([loadPosts(), loadProfile()]);
    return rss({
      title: `${profile.name} — writing`,
      description: profile.tagline,
      origin,
      feedRoute: "/feed.xml",
      homeRoute: "/",
      lang: ctx.site.lang,
      items: posts.map((p) => ({ title: p.title, route: `/writing/${p.slug}/`, date: p.date, summary: p.summary })),
    });
  },
});
