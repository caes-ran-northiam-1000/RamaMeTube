import { useThemeStore, type ThemePreference } from "../../store/themeStore";
import { Icon, type IconName } from "./icons";

const NEXT: Record<ThemePreference, ThemePreference> = { system: "light", light: "dark", dark: "system" };
const LABEL: Record<ThemePreference, string> = { system: "System", light: "Light", dark: "Dark" };
const ICON: Record<ThemePreference, IconName> = { system: "monitor", light: "sun", dark: "moon" };

export function ThemeToggle() {
  const preference = useThemeStore((state) => state.preference);
  const setPreference = useThemeStore((state) => state.setPreference);
  const next = NEXT[preference];

  return (
    <button
      type="button"
      className="theme-toggle"
      onClick={() => setPreference(next)}
      aria-label={"Theme: " + LABEL[preference] + ". Switch to " + LABEL[next]}
      title={"Appearance: " + LABEL[preference]}
    >
      <Icon name={ICON[preference]} />
      <span>{LABEL[preference]}</span>
    </button>
  );
}
