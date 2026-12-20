export type Status = Readonly<{ element: HTMLElement; set: (text: string) => void }>;

/** A polite live region. It is created empty and inserted before its text changes so assistive tech announces it. */
export function createStatus(): Status {
  const element = document.createElement("span");
  element.setAttribute("role", "status");
  element.className = "copy-email-status";
  return {
    element,
    set: (text) => {
      element.textContent = text;
    },
  };
}
