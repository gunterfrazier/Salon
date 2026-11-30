export const THEME_KEY = "chairvana-theme";
export const THEME_COLORS = { light: "#f5f0e7", dark: "#19141b" } as const;
export type ThemePreference = "system" | keyof typeof THEME_COLORS;

export function readThemePreference(value: string | null): ThemePreference {
  return value === "light" || value === "dark" ? value : "system";
}

// Run in <head> so an explicit device preference is applied before first paint.
export const themeBootstrap = `try {
  var preference = localStorage.getItem(${JSON.stringify(THEME_KEY)});
  if (preference === "light" || preference === "dark") {
    document.documentElement.dataset.theme = preference;
    var meta = document.createElement("meta");
    meta.name = "theme-color";
    meta.content = ${JSON.stringify(THEME_COLORS)}[preference];
    meta.dataset.chairvanaThemeColor = "";
    document.head.prepend(meta);
  }
} catch {}`;
