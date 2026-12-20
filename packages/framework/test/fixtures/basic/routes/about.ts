import { html, page } from "@yuweb/framework";
import { layout } from "./_layout.ts";

export default page({
  render: (ctx) => layout(ctx, "About <&>", html`<h1>About</h1><a href="${ctx.href("#top")}">top</a>`),
});
