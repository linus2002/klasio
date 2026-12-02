/** Appearance preferences mirrored into cookies so the server renders them without a flash. */
export const THEMES = ["default", "light", "dark"] as const;
export type ThemeName = (typeof THEMES)[number];
export const THEME_COOKIE = "klasio_theme";
export const A11Y_COOKIE = "klasio_a11y";

export type A11yPrefs = { fontScale: number; highContrast: boolean; reducedMotion: boolean };
export const DEFAULT_A11Y: A11yPrefs = { fontScale: 100, highContrast: false, reducedMotion: false };

export function parseTheme(v: string | undefined): ThemeName {
  return THEMES.includes(v as ThemeName) ? (v as ThemeName) : "default";
}

export function parseA11y(v: string | undefined): A11yPrefs {
  if (!v) return DEFAULT_A11Y;
  try {
    const p = JSON.parse(v) as Partial<A11yPrefs>;
    return {
      fontScale: Math.min(150, Math.max(85, Number(p.fontScale) || 100)),
      highContrast: Boolean(p.highContrast),
      reducedMotion: Boolean(p.reducedMotion),
    };
  } catch {
    return DEFAULT_A11Y;
  }
}

export const THEME_OPTIONS: { value: ThemeName; label: string; description: string }[] = [
  { value: "default", label: "Default", description: "Classroom style: white workspace with blue highlights" },
  { value: "light", label: "Light", description: "Minimal: soft grey workspace with neutral highlights" },
  { value: "dark", label: "Dark", description: "Deep charcoal surfaces, easy on the eyes" },
];
