export type AccentPreset = 'semantic' | 'monochrome';

export const ACCENT_PRESET_STORAGE_KEY = 'chirp:accent-preset';

export function parseAccentPreset(value: string | null): AccentPreset {
  return value === 'monochrome' ? 'monochrome' : 'semantic';
}

export function getStoredAccentPreset(): AccentPreset {
  try {
    return parseAccentPreset(localStorage.getItem(ACCENT_PRESET_STORAGE_KEY));
  } catch {
    return 'semantic';
  }
}

export function applyAccentPreset(preset: AccentPreset): void {
  document.documentElement.setAttribute('data-accent-preset', preset);
}

export function setAccentPreset(preset: AccentPreset): void {
  applyAccentPreset(preset);
  try {
    localStorage.setItem(ACCENT_PRESET_STORAGE_KEY, preset);
  } catch {
    // Persistence is best-effort (private browsing / blocked storage).
  }
}
