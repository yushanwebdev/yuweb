import { attrs, html, type Html, type PageContext } from "@yuweb/framework";

export type Section = "home" | "projects" | "writing" | "cv" | "contact" | "none";

const nav: readonly Readonly<{ id: Section; label: string; to: string }>[] = [
  { id: "home", label: "Home", to: "/" },
  { id: "projects", label: "Projects", to: "/projects/" },
  { id: "writing", label: "Writing", to: "/writing/" },
  { id: "cv", label: "CV", to: "/cv/" },
  { id: "contact", label: "Contact", to: "/contact/" },
];

export function layout(
  ctx: PageContext,
  o: Readonly<{ title: string; description: string; section: Section; body: Html }>,
): Html {
  const origin = ctx.site.origin;
  return html`<!doctype html>
<html lang="${ctx.site.lang}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light dark">
<title>${o.title}</title>
<meta name="description" content="${o.description}">
${ctx.canonical ? html`<link rel="canonical" href="${ctx.canonical}">` : null}
${origin ? html`<link rel="alternate" type="application/rss+xml" title="Writing" href="${ctx.href("/feed.xml")}">` : null}
<link rel="stylesheet" href="${ctx.href("/styles.css")}">
${ctx.assets}
</head>
<body>
<a class="skip-link" href="#main">Skip to content</a>
<header class="site-header">
<nav aria-label="Main">
<ul>
${nav.map((n) => html`<li><a href="${ctx.href(n.to)}"${n.id === o.section ? attrs({ "aria-current": "page" }) : null}>${n.label}</a></li>`)}
</ul>
</nav>
</header>
<main id="main">
${o.body}
</main>
<footer class="site-footer">
<p>Questions? <a href="${ctx.href("/contact/")}">Get in touch</a>.</p>
</footer>
</body>
</html>
`;
}
