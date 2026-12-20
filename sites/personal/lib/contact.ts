import { html, type Html, type PageContext } from "@yuweb/framework";
import { layout } from "./layout.ts";
import { loadProfile } from "./data.ts";

export type ContactValues = Readonly<{ name: string; email: string; message: string }>;
export type ContactErrors = Readonly<Partial<Record<"name" | "email" | "message", string>>>;
export type ContactState = Readonly<{
  action: string | undefined;
  values: ContactValues;
  errors: ContactErrors;
}>;

export const emptyContact: ContactValues = { name: "", email: "", message: "" };

/** Server-side rules; never trusts the browser. Values are trimmed. */
export function validateContact(
  fields: Readonly<Record<string, string>>,
): { values: ContactValues; errors: ContactErrors } {
  const values: ContactValues = {
    name: (fields["name"] ?? "").trim(),
    email: (fields["email"] ?? "").trim(),
    message: (fields["message"] ?? "").trim(),
  };
  const errors: { name?: string; email?: string; message?: string } = {};
  if (values.name.length > 200) errors.name = "Name must be 200 characters or fewer.";
  if (values.email === "") errors.email = "Enter your email address.";
  else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(values.email)) errors.email = "Enter an email address in the correct format, like name@example.com.";
  if (values.message === "") errors.message = "Enter a message.";
  else if (values.message.length > 2000) errors.message = "Message must be 2000 characters or fewer.";
  return { values, errors };
}

const fieldError = (id: string, errors: ContactErrors): Html =>
  errors[id as keyof ContactErrors] ? html`<p class="field-error" id="${id}-error">${errors[id as keyof ContactErrors]}</p>` : html``;

export async function contactPage(ctx: PageContext, state: ContactState): Promise<Html> {
  const profile = await loadProfile();
  const { action, values, errors } = state;
  const list = (["name", "email", "message"] as const).filter((k) => errors[k] !== undefined);
  const body = html`${list.length > 0 ? html`<div class="error-summary" role="alert" tabindex="-1">
<h2>There is a problem</h2>
<ul>
${list.map((k) => html`<li><a href="#${k}">${errors[k]}</a></li>`)}
</ul>
</div>` : null}
<h1>Contact</h1>
<p>The simplest way to reach me is by email: <a href="mailto:${profile.email}">${profile.email}</a></p>
${action === undefined ? null : html`<h2 id="form">Or send a message</h2>
<form method="post" action="${action}" class="stack">
<div class="field">
<label for="name">Name <span class="hint">(optional)</span></label>
${fieldError("name", errors)}
${errors.name !== undefined
  ? html`<input id="name" name="name" type="text" autocomplete="name" value="${values.name}" aria-invalid="true" aria-describedby="name-error">`
  : html`<input id="name" name="name" type="text" autocomplete="name" value="${values.name}">`}
</div>
<div class="field">
<label for="email">Email</label>
${fieldError("email", errors)}
${errors.email !== undefined
  ? html`<input id="email" name="email" type="email" autocomplete="email" required value="${values.email}" aria-invalid="true" aria-describedby="email-error">`
  : html`<input id="email" name="email" type="email" autocomplete="email" required value="${values.email}">`}
</div>
<div class="field">
<label for="message">Message</label>
${fieldError("message", errors)}
${errors.message !== undefined
  ? html`<textarea id="message" name="message" rows="6" maxlength="2000" required aria-invalid="true" aria-describedby="message-error">${values.message}</textarea>`
  : html`<textarea id="message" name="message" rows="6" maxlength="2000" required>${values.message}</textarea>`}
</div>
<p><button type="submit">Send message</button></p>
</form>`}`;
  return layout(ctx, {
    title: list.length > 0 ? "Error: Contact" : "Contact",
    description: "How to get in touch.",
    section: "contact",
    body,
  });
}
