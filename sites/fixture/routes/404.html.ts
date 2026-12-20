import { html, page } from "@yuweb/framework";
import { layout } from "../lib/layout.ts";

export default page({
  render: (ctx) =>
    layout(ctx, {
      title: "Not found",
      description: "That page does not exist.",
      body: html`<h1>Not found</h1>
<p>Nothing here. Go back to the <a href="${ctx.href("/")}">home page</a>.</p>`,
    }),
});
