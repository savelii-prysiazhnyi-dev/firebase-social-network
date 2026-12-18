import { describe, expect, it } from 'vitest';
import { parseAccentPreset } from './accent-preset';

describe('parseAccentPreset', () => {
  it('returns monochrome only for the exact stored value', () => {
    expect(parseAccentPreset('monochrome')).toBe('monochrome');
  });

  it('falls back to semantic for unknown or missing values', () => {
    expect(parseAccentPreset(null)).toBe('semantic');
    expect(parseAccentPreset('')).toBe('semantic');
    expect(parseAccentPreset('neon')).toBe('semantic');
  });
});
