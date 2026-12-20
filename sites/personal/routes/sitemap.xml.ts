import { file, sitemap } from "@yuweb/framework";

export default file({
  render: (ctx) => {
    const origin = ctx.site.origin;
    if (origin === undefined) return null;
    return sitemap({ origin, routes: ctx.routes.filter((r) => r !== "/404.html") });
  },
});
