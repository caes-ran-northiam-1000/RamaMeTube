import { useEffect, useId, useRef, useState } from "react";

const RATES = [0.5, 0.75, 1, 1.25, 1.5, 2];

interface Props {
  value: number;
  onChange: (rate: number) => void;
}

export function SpeedMenu({ value, onChange }: Props) {
  const [open, setOpen] = useState(false);
  const menuId = useId();
  const rootRef = useRef<HTMLDivElement>(null);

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

  return (
    <div className="menu" ref={rootRef}>
      <button type="button" aria-haspopup="menu" aria-expanded={open} aria-controls={menuId} onClick={() => setOpen((o) => !o)}>
        {value}×
      </button>
      {open && (
        <ul id={menuId} className="menu-list" role="menu">
          {RATES.map((rate) => (
            <li key={rate} role="none">
              <button
                type="button"
                role="menuitemradio"
                aria-checked={value === rate}
                className={value === rate ? "menu-item active" : "menu-item"}
                onClick={() => {
                  onChange(rate);
                  setOpen(false);
                }}
              >
                {rate}×
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
