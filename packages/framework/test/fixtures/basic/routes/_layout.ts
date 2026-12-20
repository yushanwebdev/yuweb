import { html, type Html, type PageContext } from "@yuweb/framework";

export function layout(ctx: PageContext, title: string, body: Html): Html {
  return html`<!doctype html>
<html lang="${ctx.site.lang}">
<head>
<meta charset="utf-8">
<title>${title}</title>
<link rel="canonical" href="${ctx.canonical ?? ctx.route}">
<link rel="stylesheet" href="${ctx.href("/styles.css")}">
</head>
<body>
<nav><a href="${ctx.href("/")}">Home</a> <a href="${ctx.href("/about/")}">About</a> <a href="${ctx.href("/static-page.html")}">Static</a></nav>
<main>${body}</main>
</body>
</html>
`;
}
