// A small helper for building the window's elements. No framework: the
// window is a few dozen elements (decision D-010, minimal tooling).

type Child = Node | string | false | null | undefined;
type Handler = (event: never) => void;
type AttributeValue = string | number | boolean | null | undefined | Handler;

/**
 * Creates an element. In `attributes`:
 *   - a function under `onclick`, `onkeydown`… is added as a listener;
 *   - `html` sets trusted markup (our own icons, never text from a file);
 *   - `true` writes an empty attribute; `false`, null and undefined write nothing;
 *   - anything else becomes the attribute's text.
 */
export function h<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  attributes: Record<string, AttributeValue> = {},
  ...children: Child[]
): HTMLElementTagNameMap[K] {
  const element = document.createElement(tag);
  for (const [name, value] of Object.entries(attributes)) {
    if (value === false || value === null || value === undefined) continue;
    if (typeof value === 'function') {
      element.addEventListener(name.slice(2), value as EventListener);
    } else if (name === 'html') {
      element.innerHTML = String(value);
    } else {
      element.setAttribute(name, value === true ? '' : String(value));
    }
  }
  element.append(...children.filter((child): child is Node | string => !!child || child === ''));
  return element;
}

/** Puts values into a message: "{name}" is replaced by values.name. */
export function fill(template: string, values: object): string {
  const lookup = values as Record<string, unknown>;
  return template.replace(/\{(\w+)\}/g, (whole, key: string) =>
    key in lookup ? String(lookup[key]) : whole,
  );
}

/** The elements inside `root` that the Tab key can reach, in order. */
export function focusable(root: HTMLElement): HTMLElement[] {
  const selector =
    'button:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"]), [contenteditable="true"]';
  return [...root.querySelectorAll<HTMLElement>(selector)].filter(
    (element) => element.offsetParent !== null || element === document.activeElement,
  );
}

/** Keeps Tab and Shift+Tab inside `root` (for a dialog). */
export function trapFocus(root: HTMLElement, event: KeyboardEvent): void {
  if (event.key !== 'Tab') return;
  const items = focusable(root);
  const first = items[0];
  const last = items[items.length - 1];
  if (!first || !last) return;
  const current = document.activeElement;
  if (event.shiftKey && (current === first || !root.contains(current))) {
    event.preventDefault();
    last.focus();
  } else if (!event.shiftKey && (current === last || !root.contains(current))) {
    event.preventDefault();
    first.focus();
  }
}
