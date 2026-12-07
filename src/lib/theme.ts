export type ThemeId = "classic" | "dark";

export const THEME_STORAGE_KEY = "dbase-theme";

export function isThemeId(value: string | null | undefined): value is ThemeId {
  return value === "classic" || value === "dark";
}

export function getStoredTheme(): ThemeId {
  try {
    const stored = localStorage.getItem(THEME_STORAGE_KEY);
    if (stored === "studio") {
      localStorage.setItem(THEME_STORAGE_KEY, "dark");
      return "dark";
    }
    if (isThemeId(stored)) return stored;
  } catch {
    /* ignore storage errors */
  }
  return "classic";
}

export function applyTheme(theme: ThemeId) {
  document.documentElement.dataset.theme = theme;
}

export function setStoredTheme(theme: ThemeId) {
  applyTheme(theme);
  try {
    localStorage.setItem(THEME_STORAGE_KEY, theme);
  } catch {
    /* ignore storage errors */
  }
}

export function toggleTheme(current: ThemeId): ThemeId {
  return current === "classic" ? "dark" : "classic";
}
