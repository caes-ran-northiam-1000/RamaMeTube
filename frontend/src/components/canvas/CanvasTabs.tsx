export type CanvasKind = "note" | "memo" | "journal" | "checklist" | "photo";

const TABS: { value: CanvasKind; label: string }[] = [
  { value: "note", label: "Notes" },
  { value: "memo", label: "Memos" },
  { value: "journal", label: "Journal" },
  { value: "checklist", label: "Checklists" },
  { value: "photo", label: "Cards" },
];

interface Props {
  value: CanvasKind | "all";
  counts: Partial<Record<CanvasKind, number>>;
  onChange: (value: CanvasKind | "all") => void;
}

export function CanvasTabs({ value, counts, onChange }: Props) {
  const all = Object.values(counts).reduce((sum, n) => sum + (n ?? 0), 0);
  return (
    <div className="tabs" role="tablist" aria-label="Filter notes">
      <button type="button" role="tab" aria-selected={value === "all"} className={value === "all" ? "tab active" : "tab"} onClick={() => onChange("all")}>
        All ({all})
      </button>
      {TABS.map((tab) => (
        <button
          key={tab.value}
          type="button"
          role="tab"
          aria-selected={value === tab.value}
          className={value === tab.value ? "tab active" : "tab"}
          onClick={() => onChange(tab.value)}
        >
          {tab.label} ({counts[tab.value] ?? 0})
        </button>
      ))}
    </div>
  );
}
