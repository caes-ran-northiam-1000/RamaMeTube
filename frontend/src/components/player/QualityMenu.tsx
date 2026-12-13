import { useEffect, useId, useRef, useState } from "react";

interface Props {
  options: string[];
  value: string;
  onChange: (value: string) => void;
}

export function QualityMenu({ options, value, onChange }: Props) {
  const [open, setOpen] = useState(false);
  const menuId = useId();
  const rootRef = useRef<HTMLDivElement>(null);

  // Close on outside click or Escape.
  useEffect(() => {
    if (!open) return;
    const onPointer = (e: PointerEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("pointerdown", onPointer);
    window.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onPointer);
      window.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const label = value === "auto" ? "Auto" : value;

  return (
    <div className="menu" ref={rootRef}>
      <button type="button" aria-haspopup="menu" aria-expanded={open} aria-controls={menuId} onClick={() => setOpen((o) => !o)}>
        Quality: {label}
      </button>
      {open && (
        <ul id={menuId} className="menu-list" role="menu">
          {["auto", ...options].map((opt) => (
            <li key={opt} role="none">
              <button
                type="button"
                role="menuitemradio"
                aria-checked={value === opt}
                className={value === opt ? "menu-item active" : "menu-item"}
                onClick={() => {
                  onChange(opt);
                  setOpen(false);
                }}
              >
                {opt === "auto" ? "Auto" : opt}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
