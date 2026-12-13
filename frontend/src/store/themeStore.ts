import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import { safeStorage } from "../lib/safeStorage";

export type ThemePreference = "light" | "dark" | "system";

function applyTheme(theme: ThemePreference): void {
  const root = document.documentElement;
  if (theme === "system") {
    // No attribute lets the prefers-color-scheme rule in themes.css decide.
    root.removeAttribute("data-theme");
  } else {
    root.setAttribute("data-theme", theme);
  }
}

interface ThemeState {
  preference: ThemePreference;
  setPreference: (preference: ThemePreference) => void;
}

export const useThemeStore = create<ThemeState>()(
  persist(
    (set) => ({
      preference: "system",
      setPreference: (preference) => {
        set({ preference });
        applyTheme(preference);
      },
    }),
    {
      name: "rmt-theme",
      storage: createJSONStorage(() => safeStorage),
    },
  ),
);

/** Call once at startup, before first render, so there's no flash of the wrong theme. */
export function initTheme(): void {
  applyTheme(useThemeStore.getState().preference);
}
