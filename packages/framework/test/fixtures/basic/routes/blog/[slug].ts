import { dynamicPage, html } from "@yuweb/framework";
import { layout } from "../_layout.ts";

export default dynamicPage({
  entries: () => [
    { params: { slug: "hello" }, data: { title: "Hello" } },
    { params: { slug: "world" }, data: { title: "World" } },
  ],
  render: (ctx, data: { title: string }) => layout(ctx, data.title, html`<h1>${data.title}</h1>`),
});
