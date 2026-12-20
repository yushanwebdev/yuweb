import { attrs, html, type Html, type PageContext } from "@yuweb/framework";

const nav: readonly Readonly<{ to: string; label: string }>[] = [
  { to: "/", label: "Home" },
  { to: "/recipes/", label: "Recipes" },
  { to: "/faq/", label: "FAQ" },
  { to: "/filter/", label: "Filter" },
  { to: "/about.html", label: "About" },
  { to: "/contact/", label: "Contact" },
];

export function layout(ctx: PageContext, o: Readonly<{ title: string; description: string; body: Html }>): Html {
  return html`<!doctype html>
<html lang="${ctx.site.lang}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light dark">
<title>${o.title} · Pantry Notes</title>
<meta name="description" content="${o.description}">
<link rel="stylesheet" href="${ctx.href("/fixture.css")}">
${ctx.assets}
</head>
<body>
<a class="skip-link" href="#main">Skip to content</a>
<header>
<nav aria-label="Main">
<ul>
${nav.map((n) => html`<li><a href="${ctx.href(n.to)}"${ctx.route === n.to ? attrs({ "aria-current": "page" }) : null}>${n.label}</a></li>`)}
</ul>
</nav>
</header>
<main id="main">
${o.body}
</main>
</body>
</html>
`;
}
