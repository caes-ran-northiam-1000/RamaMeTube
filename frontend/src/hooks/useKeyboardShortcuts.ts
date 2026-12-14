import { useEffect, useRef } from "react";

export type ShortcutMap = Record<string, () => void>;

const TEXT_TAGS = new Set(["INPUT", "TEXTAREA", "SELECT", "OPTION"]);
const INTERACTIVE_SELECTOR = [
  "button",
  "a[href]",
  "input",
  "textarea",
  "select",
  "summary",
  "[role='button']",
  "[role='link']",
  "[role='menuitem']",
  "[role='slider']",
  "[role='checkbox']",
  "[role='radio']",
  "[contenteditable='true']",
  "[tabindex]:not([tabindex='-1'])",
].join(",");

function isTyping(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (target.isContentEditable || target.hasAttribute("contenteditable")) return true;
  if (TEXT_TAGS.has(target.tagName)) return true;

  // Preserve native keyboard behavior for focused controls and links. The video
  // element itself remains eligible so the player can still be operated by keys.
  if (target.tagName === "VIDEO") return false;
  return target.closest(INTERACTIVE_SELECTOR) !== null;
}

/**
 * Keys are matched on KeyboardEvent.key. Use " " for space, "k", "j", "l", "m", "f",
 * "ArrowLeft" and "ArrowRight". Letters match either case.
 */
export function useKeyboardShortcuts(shortcuts: ShortcutMap, enabled = true) {
  const ref = useRef(shortcuts);
  ref.current = shortcuts;

  useEffect(() => {
    if (!enabled) return;

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      if (isTyping(event.target)) return;

      const handler = ref.current[event.key] ?? ref.current[event.key.toLowerCase()];
      if (!handler) return;
      event.preventDefault();
      handler();
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [enabled]);
}
