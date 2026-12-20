import { html, page } from "@yuweb/framework";

export default page({
  render: (ctx) => html`<!doctype html><html lang="en"><head><meta charset="utf-8"><title>y</title>${ctx.assets}</head><body><p>plain page</p></body></html>`,
});
