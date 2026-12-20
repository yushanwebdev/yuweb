import { html, page } from "@yuweb/framework";
import { layout } from "../lib/layout.ts";

const questions: readonly Readonly<{ q: string; a: string }>[] = [
  { q: "Can I substitute ingredients?", a: "Usually, yes. Swap like for like and adjust seasoning to taste." },
  { q: "How long do leftovers keep?", a: "Most cooked dishes keep for three days in the fridge." },
  { q: "Do I need special equipment?", a: "A good knife, a heavy pan and an oven cover almost everything here." },
];

export default page({
  render: (ctx) =>
    layout(ctx, {
      title: "FAQ",
      description: "Frequently asked questions.",
      body: html`<h1>FAQ</h1>
${questions.map((x) => html`<details name="faq">
<summary>${x.q}</summary>
<p>${x.a}</p>
</details>`)}`,
    }),
});
