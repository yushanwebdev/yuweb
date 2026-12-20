/**
 * Manual-copy fallback: show the address in a visible element after `anchor`
 * and select its text, so the user can copy with the keyboard. Returns true if
 * a selection was made.
 */
export function selectAddress(anchor: Element, address: string): boolean {
  let target = anchor.parentElement?.querySelector<HTMLElement>("[data-copy-email-fallback]") ?? null;
  if (target === null) {
    target = document.createElement("code");
    target.className = "copy-email-fallback";
    target.setAttribute("data-copy-email-fallback", "");
    target.textContent = address;
    anchor.parentElement?.append(target);
  }
  const selection = window.getSelection();
  if (selection === null) return false;
  const range = document.createRange();
  range.selectNodeContents(target);
  selection.removeAllRanges();
  selection.addRange(range);
  return true;
}
