import { html, page } from "@yuweb/framework";
import { layout } from "../../lib/layout.ts";

export default page(
  {
    modules: ["copy-email"],
    render: (ctx) =>
      layout(ctx, {
        title: "Contact",
        description: "Get in touch.",
        body: html`<h1>Contact</h1>
<p>Write to us at <a href="mailto:hello@example.com" data-copy-email>hello@example.com</a>.</p>`,
      }),
  },
);
