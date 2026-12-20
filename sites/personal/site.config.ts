import { defineSite } from "@yuweb/framework";

export default defineSite({ origin: process.env["SITE_ORIGIN"] || undefined, lang: "en" });
