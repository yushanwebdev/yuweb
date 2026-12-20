import { html, page } from "@yuweb/framework";

export default page({
  modules: ["hello"],
  render: (ctx) => html`<!doctype html><html lang="en"><head><meta charset="utf-8"><title>x</title>${ctx.assets}</head><body><p>module page</p><a href="${ctx.href("/plain/")}">plain</a></body></html>`,
});
