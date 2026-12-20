import { html, page } from "@yuweb/framework";
import { layout } from "./_layout.ts";

export default page({ render: (ctx) => layout(ctx, "Not found", html`<h1>Not found</h1>`) });
