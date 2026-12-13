import { useEffect, useRef } from "react";

export type ShortcutMap = Record<string, () => void>;

const TEXT_TAGS = new Set(["INPUT", "TEXTAREA", "SELECT"]);

function isTyping(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return target.isContentEditable || target.hasAttribute("contenteditable") || TEXT_TAGS.has(target.tagName);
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
