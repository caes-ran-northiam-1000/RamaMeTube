interface Props<T extends string> {
  options: { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
}

/** Accessible, controlled tabs used to switch between library views. */
export function ModeTabs<T extends string>({ options, value, onChange }: Props<T>) {
  return (
    <div className="tabs" role="tablist" aria-label="View mode">
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          role="tab"
          aria-selected={value === option.value}
          className={value === option.value ? "tab active" : "tab"}
          onClick={() => onChange(option.value)}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}
