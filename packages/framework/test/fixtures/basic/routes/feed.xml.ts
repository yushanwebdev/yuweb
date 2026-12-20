import { file, rss } from "@yuweb/framework";

export default file({
  render: (ctx) => {
    if (ctx.site.origin === undefined) return null;
    return rss({
      title: "Feed", description: "d", origin: ctx.site.origin, feedRoute: "/feed.xml", homeRoute: "/", lang: "en",
      items: [{ title: "Hello", route: "/blog/hello/", date: "2024-01-02", summary: "s" }],
    });
  },
});
