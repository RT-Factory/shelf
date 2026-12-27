/** Themes a person can pick. No cookie = the device setting. Colours are in src/styles/tokens.css. */
export const THEMES = {
  light: { label: 'Light', scheme: 'light' },
  dark: { label: 'Dark', scheme: 'dark' },
  sepia: { label: 'Sepia', scheme: 'light' },
  ocean: { label: 'Ocean', scheme: 'light' },
  midnight: { label: 'Midnight', scheme: 'dark' },
  contrast: { label: 'High contrast', scheme: 'light' },
} as const;
export type Theme = keyof typeof THEMES;
export const DEVICE = 'Same as my device';
/** The picked theme, or undefined for anything we don't know (then the device decides). */
export const asTheme = (t: unknown): Theme | undefined =>
  typeof t === 'string' && Object.hasOwn(THEMES, t) ? (t as Theme) : undefined;
