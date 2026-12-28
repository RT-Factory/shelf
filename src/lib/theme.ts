/** Themes a person can pick. No cookie = the device setting. Colours are in src/styles/tokens.css. */
export const THEMES = {
  light: { label: 'Light', scheme: 'light', swatch: ['#ECEEEA', '#1D4A3B'] },
  dark: { label: 'Dark', scheme: 'dark', swatch: ['#151816', '#8FD0B2'] },
  sepia: { label: 'Sepia', scheme: 'light', swatch: ['#F1E7D3', '#6B3F1D'] },
  ocean: { label: 'Ocean', scheme: 'light', swatch: ['#E6EEF4', '#0F4C75'] },
  midnight: { label: 'Midnight', scheme: 'dark', swatch: ['#000000', '#9CC4FF'] },
  contrast: { label: 'High contrast', scheme: 'light', swatch: ['#FFFFFF', '#00331F'] },
} as const;
export type Theme = keyof typeof THEMES;
export const DEVICE = 'Same as my device';
/** Circle colours: [page background, main colour]. Must match --wall and --room in tokens.css (theme.test.ts checks). The device circle is light and dark page backgrounds. */
export const DEVICE_SWATCH = [THEMES.light.swatch[0], THEMES.dark.swatch[0]] as const;
/** The picked theme, or undefined for anything we don't know (then the device decides). */
export const asTheme = (t: unknown): Theme | undefined =>
  typeof t === 'string' && Object.hasOwn(THEMES, t) ? (t as Theme) : undefined;
