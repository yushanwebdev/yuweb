import { createStatus } from "./lib/status.js";

const SELECTOR = "a[data-copy-email]";

function addressOf(link: HTMLAnchorElement): string {
  const raw = link.getAttribute("href") ?? "";
  const address = raw.replace(/^mailto:/i, "").split("?")[0] ?? "";
  try {
    return decodeURIComponent(address);
  } catch {
    return address;
  }
}

function mount(link: HTMLAnchorElement): void {
  if (link.hasAttribute("data-enhanced")) return;
  link.setAttribute("data-enhanced", "");
  const address = addressOf(link);
  const controller = new AbortController();
  const status = createStatus();
  const button = document.createElement("button");
  button.type = "button";
  button.className = "copy-email-button";
  button.textContent = "Copy address";
  link.after(" ", button, " ", status.element);

  button.addEventListener(
    "click",
    async () => {
      try {
        if (!navigator.clipboard?.writeText) throw new Error("Clipboard API unavailable");
        await navigator.clipboard.writeText(address);
        status.set("Address copied.");
      } catch {
        const { selectAddress } = await import("./lib/select-fallback.js");
        status.set(
          selectAddress(link, address)
            ? "Copy is blocked here. The address is selected: press Ctrl+C or Cmd+C."
            : "Copy is blocked here. Please copy the address manually.",
        );
      }
    },
    { signal: controller.signal },
  );
}

for (const link of document.querySelectorAll<HTMLAnchorElement>(SELECTOR)) mount(link);
