export type ThemeId = "butter" | "obsidian";

export type FontId = "merienda";

export const FONT_STORAGE_KEY = "remispace-font";

export const FONTS: { id: FontId; name: string; blurb: string; fontClass: string }[] = [
  {
    id: "merienda",
    name: "Flow",
    blurb: "Playful, organic cursive handwriting.",
    fontClass: "font-merienda",
  },
];

export const FONT_IDS = FONTS.map((f) => f.id);

export function isFontId(val: unknown): val is FontId {
  return typeof val === "string" && (FONT_IDS as string[]).includes(val);
}

export function applyFontClass(_font: FontId = "merienda") {
  if (typeof document === "undefined") return;
  const root = document.documentElement;
  root.classList.add("font-merienda");
}

export type ThemeDef = {
  id: ThemeId;
  name: string;
  blurb: string;
  swatches: string[];
  isDark: boolean;
};

export const THEMES: ThemeDef[] = [
  {
    id: "butter",
    name: "Butter",
    blurb: "Warm cream + soft butter (Light)",
    swatches: ["oklch(0.99 0.02 100)", "oklch(0.93 0.06 95)", "oklch(0.66 0.13 80)"],
    isDark: false,
  },
  {
    id: "obsidian",
    name: "Obsidian Gold",
    blurb: "Pitch carbon + warm glowing amber (Dark)",
    swatches: ["oklch(0.13 0.01 260)", "oklch(0.22 0.02 80)", "oklch(0.78 0.16 75)"],
    isDark: true,
  },
];

export const THEME_IDS = THEMES.map((t) => t.id);
export const THEME_STORAGE_KEY = "remispace-theme";

const LEGACY_DARK_THEMES = new Set(["emerald", "velvet", "sapphire", "obsidian"]);

export function isThemeId(value: unknown): value is ThemeId {
  return typeof value === "string" && (THEME_IDS as string[]).includes(value);
}

export function normalizeThemeId(value: unknown): ThemeId {
  if (value === "obsidian" || (typeof value === "string" && LEGACY_DARK_THEMES.has(value))) {
    return "obsidian";
  }
  return "butter";
}

export function applyThemeClass(theme: ThemeId) {
  if (typeof document === "undefined") return;
  const root = document.documentElement;
  THEME_IDS.forEach((id) => root.classList.remove(`theme-${id}`));
  root.classList.add(`theme-${theme}`);

  if (theme === "obsidian") {
    root.classList.add("dark");
  } else {
    root.classList.remove("dark");
  }
}
