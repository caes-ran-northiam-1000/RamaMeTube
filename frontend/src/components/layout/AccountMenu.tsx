import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";

interface Props {
  userLabel: string;
  onSignOut: () => void;
}

/** Account avatar with a dropdown for the secondary pages and sign-out. */
export function AccountMenu({ userLabel, onSignOut }: Props) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const initial = (userLabel.trim()[0] ?? "?").toUpperCase();

  return (
    <div className="account" ref={ref}>
      <button
        type="button"
        className="avatar"
        aria-label={`Account menu for ${userLabel || "your account"}`}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
      >
        {initial}
      </button>
      {open && (
        <div className="account-menu" role="menu">
          {userLabel && <p className="account-name muted">{userLabel}</p>}
          <Link role="menuitem" to="/settings" onClick={() => setOpen(false)}>Settings</Link>
          <Link role="menuitem" to="/trash" onClick={() => setOpen(false)}>Trash</Link>
          <button role="menuitem" type="button" onClick={() => { setOpen(false); onSignOut(); }}>
            Sign out
          </button>
        </div>
      )}
    </div>
  );
}
