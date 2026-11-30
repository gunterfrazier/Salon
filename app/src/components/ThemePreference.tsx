"use client";

import { useEffect, useId, useState, type ChangeEvent } from "react";
import { readThemePreference, THEME_COLORS, THEME_KEY, type ThemePreference as Preference } from "@/lib/ui/theme";

function applyThemeColor(next: Preference) {
  const meta = document.querySelector<HTMLMetaElement>("meta[data-chairvana-theme-color]");
  if (next === "system") meta?.remove();
  else {
    const tag = meta ?? document.createElement("meta");
    tag.name = "theme-color";
    tag.content = THEME_COLORS[next];
    tag.dataset.chairvanaThemeColor = "";
    if (!meta) document.head.prepend(tag);
  }
}

export function ThemePreference() {
  const id = useId();
  const descriptionId = useId();
  const [preference, setPreference] = useState<Preference>("system");

  useEffect(() => {
    const saved = readThemePreference(document.documentElement.dataset.theme ?? null);
    // The bootstrap has already applied the saved preference before hydration.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setPreference(saved);
    applyThemeColor(saved);
  }, []);

  function change(event: ChangeEvent<HTMLSelectElement>) {
    const next = readThemePreference(event.target.value);
    setPreference(next);
    if (next === "system") delete document.documentElement.dataset.theme;
    else document.documentElement.dataset.theme = next;
    applyThemeColor(next);
    try {
      if (next === "system") localStorage.removeItem(THEME_KEY);
      else localStorage.setItem(THEME_KEY, next);
    } catch {
      // The selected theme can still be used for the current page.
    }
  }

  return (
    <div>
      <label htmlFor={id} className="block font-semibold">Appearance</label>
      <p id={descriptionId} className="mt-1 text-sm text-muted">Choose a theme for this device.</p>
      <select id={id} aria-describedby={descriptionId} className="mt-3 w-full rounded-lg border border-muted bg-background px-3 py-2.5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground" value={preference} onChange={change}>
        <option value="system">Use device setting</option>
        <option value="light">Light</option>
        <option value="dark">Dark</option>
      </select>
    </div>
  );
}
