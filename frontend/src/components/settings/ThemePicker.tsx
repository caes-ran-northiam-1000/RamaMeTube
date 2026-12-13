type Preference = "system" | "light" | "dark";

interface Props {
  value: Preference;
  onChange: (value: Preference) => void;
}

const OPTIONS: { value: Preference; label: string }[] = [
  { value: "system", label: "Match system" },
  { value: "light", label: "Light" },
  { value: "dark", label: "Dark" },
];

export function ThemePicker({ value, onChange }: Props) {
  return (
    <fieldset className="stack">
      <legend>Theme</legend>
      {OPTIONS.map((opt) => (
        <label key={opt.value} className="row">
          <input type="radio" name="theme" value={opt.value} checked={value === opt.value} onChange={() => onChange(opt.value)} />
          {opt.label}
        </label>
      ))}
    </fieldset>
  );
}
