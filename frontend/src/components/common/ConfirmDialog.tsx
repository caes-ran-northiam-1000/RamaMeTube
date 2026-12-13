import { useEffect, useId, useRef, type ReactNode } from "react";

interface Props {
  title: string;
  body: string;
  confirmLabel?: string;
  onConfirm: () => void;
  onCancel: () => void;
  children?: ReactNode;
}

export function ConfirmDialog({ title, body, confirmLabel = "Confirm", onConfirm, onCancel, children }: Props) {
  const titleId = useId();
  const dialogRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    dialogRef.current?.querySelector<HTMLElement>("input, button")?.focus();

    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onCancel();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      previous?.focus();
    };
  }, [onCancel]);

  return (
    <div className="modal-backdrop" onClick={onCancel}>
      <div
        ref={dialogRef}
        className="modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        onClick={(e) => e.stopPropagation()}
      >
        <h2 id={titleId}>{title}</h2>
        <p className="muted">{body}</p>
        {children ?? (
          <div className="row modal-actions">
            <button type="button" onClick={onCancel}>Cancel</button>
            <button type="button" className="danger" onClick={onConfirm}>{confirmLabel}</button>
          </div>
        )}
        {children && (
          <div className="modal-actions">
            <button type="button" onClick={onCancel}>Cancel</button>
          </div>
        )}
      </div>
    </div>
  );
}
