import { html, page } from "@yuweb/framework";
import { postItem } from "../../lib/cards.ts";
import { loadPosts } from "../../lib/data.ts";
import { layout } from "../../lib/layout.ts";

export default page({
  render: async (ctx) => {
    const posts = await loadPosts();
    return layout(ctx, {
      title: "Writing",
      description: "Posts and notes.",
      section: "writing",
      body: html`<h1>Writing</h1>
<ul class="list">
${posts.map((p) => postItem(p, ctx, 2))}
</ul>`,
    });
  },
});
