import { html, page } from "@yuweb/framework";
import { layout } from "../lib/layout.ts";

export default page({
  render: (ctx) =>
    layout(ctx, {
      title: "Page not found",
      description: "The page you asked for does not exist.",
      section: "none",
      body: html`<h1>Page not found</h1>
<p>That page does not exist. Try the <a href="${ctx.href("/")}">home page</a> or the <a href="${ctx.href("/projects/")}">projects</a>.</p>`,
    }),
});
