import { html, page } from "@yuweb/framework";
import { layout } from "../../lib/layout.ts";

export default page({
  render: (ctx) =>
    layout(ctx, {
      title: "Message sent",
      description: "Your message has been sent.",
      section: "contact",
      body: html`<h1>Thank you</h1>
<p>Your message has been sent. I will reply by email.</p>
<p><a href="${ctx.href("/")}">Back to the home page</a></p>`,
    }),
});
