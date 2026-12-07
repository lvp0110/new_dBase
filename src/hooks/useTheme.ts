import { useCallback, useState } from "react";
import {
  applyTheme,
  getStoredTheme,
  setStoredTheme,
  toggleTheme,
  type ThemeId,
} from "../lib/theme.ts";

export function useTheme() {
  const [theme, setTheme] = useState<ThemeId>(() => {
    const initial = getStoredTheme();
    applyTheme(initial);
    return initial;
  });

  const set = useCallback((next: ThemeId) => {
    setStoredTheme(next);
    setTheme(next);
  }, []);

  const toggle = useCallback(() => {
    setTheme((current) => {
      const next = toggleTheme(current);
      setStoredTheme(next);
      return next;
    });
  }, []);

  return { theme, setTheme: set, toggleTheme: toggle };
}
