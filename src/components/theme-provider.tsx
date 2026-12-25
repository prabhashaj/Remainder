import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";

import { supabase } from "@/integrations/supabase/client";
import {
  applyFontClass,
  applyThemeClass,
  FONT_STORAGE_KEY,
  normalizeThemeId,
  THEME_STORAGE_KEY,
  type FontId,
  type ThemeId,
} from "@/lib/themes";

type ThemeContextValue = {
  theme: ThemeId;
  font: FontId;
  isDark: boolean;
  /** Applies instantly (live preview) without persisting. */
  previewTheme: (theme: ThemeId) => void;
  /** Applies and persists to the signed-in profile. */
  setTheme: (theme: ThemeId) => void;
  /** Toggles between Butter (light) and Obsidian Gold (dark). */
  toggleTheme: () => void;
};

const ThemeContext = createContext<ThemeContextValue | null>(null);

function readStoredTheme(): ThemeId {
  if (typeof window === "undefined") return "butter";
  const stored = window.localStorage.getItem(THEME_STORAGE_KEY);
  return normalizeThemeId(stored);
}

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [theme, setThemeState] = useState<ThemeId>("butter");
  const font: FontId = "merienda";

  // Hydrate from this browser first (instant), then reconcile with the profile.
  useEffect(() => {
    const localTheme = readStoredTheme();
    setThemeState(localTheme);
    applyThemeClass(localTheme);
    applyFontClass("merienda");
    window.localStorage.setItem(FONT_STORAGE_KEY, "merienda");

    let cancelled = false;
    void (async () => {
      const { data } = await supabase.auth.getSession();
      const userId = data.session?.user.id;
      if (!userId || cancelled) return;
      const { data: profile } = await supabase
        .from("profiles")
        .select("theme")
        .eq("id", userId)
        .maybeSingle();
      if (cancelled || !profile?.theme) return;

      const resolved = normalizeThemeId(profile.theme);
      setThemeState(resolved);
      applyThemeClass(resolved);
      window.localStorage.setItem(THEME_STORAGE_KEY, resolved);
    })();

    return () => {
      cancelled = true;
    };
  }, []);

  const previewTheme = useCallback((next: ThemeId) => {
    setThemeState(next);
    applyThemeClass(next);
  }, []);

  const setTheme = useCallback(
    (next: ThemeId) => {
      previewTheme(next);
      window.localStorage.setItem(THEME_STORAGE_KEY, next);
      void (async () => {
        const { data } = await supabase.auth.getSession();
        const userId = data.session?.user.id;
        if (!userId) return;
        await supabase.from("profiles").update({ theme: next, font: "merienda" }).eq("id", userId);
      })();
    },
    [previewTheme],
  );

  const toggleTheme = useCallback(() => {
    setTheme(theme === "obsidian" ? "butter" : "obsidian");
  }, [theme, setTheme]);

  const isDark = theme === "obsidian";

  const value = useMemo(
    () => ({ theme, font, isDark, previewTheme, setTheme, toggleTheme }),
    [theme, font, isDark, previewTheme, setTheme, toggleTheme],
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme() {
  const ctx = useContext(ThemeContext);
  if (!ctx) throw new Error("useTheme must be used inside ThemeProvider");
  return ctx;
}
