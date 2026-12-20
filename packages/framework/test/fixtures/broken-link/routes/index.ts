import { html, page } from "@yuweb/framework";

export default page({
  render: (ctx) => html`<!doctype html><html lang="en"><head><meta charset="utf-8"><title>x</title></head><body><a href="${ctx.href("/missing-target/")}">x</a></body></html>`,
});
