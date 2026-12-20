import { page } from "@yuweb/framework";
import { contactPage, emptyContact } from "../../lib/contact.ts";

export default page({
  render: (ctx) =>
    contactPage(ctx, { action: process.env["CONTACT_ACTION"] || undefined, values: emptyContact, errors: {} }),
});
