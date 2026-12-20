import { html, page } from "@yuweb/framework";
import { layout } from "./_layout.ts";

export default page({
  render: (ctx) => layout(ctx, "Home", html`<h1>Home</h1><p>${ctx.routes.length} pages</p><a href="${ctx.href("/blog/hello/#top")}">Hello</a>`),
});
