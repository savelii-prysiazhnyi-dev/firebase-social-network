import { describe, expect, it } from 'vitest';
import {
  buildSearchTokens,
  extractQueryTokens,
  matchesAllQueryTokens,
} from './search-tokens.util.js';

describe('search-tokens.util', () => {
  it('generates normalized lowercase words and prefixes with diacritics stripped', () => {
    const tokens = buildSearchTokens('Café Firestore', 'Transactions rock');
    expect(tokens).toContain('cafe');
    expect(tokens).toContain('ca');
    expect(tokens).toContain('caf');
    expect(tokens).toContain('firestore');
    expect(tokens).toContain('fire');
    expect(tokens).toContain('transact');
  });

  it('preserves Cyrillic distinctions and matches mixed-language prefixes', () => {
    const tokens = buildSearchTokens('КИЇВ Привіт', 'Firebase йод 42');
    expect(tokens).toEqual(
      expect.arrayContaining(['київ', 'прив', 'йод', '42']),
    );
    expect(tokens).not.toContain('киів');
    expect(tokens).not.toContain('иод');
    expect(extractQueryTokens('Киі\u0308в Firebase')).toEqual([
      'firebase',
      'київ',
    ]);
    expect(
      matchesAllQueryTokens(
        'Київ',
        'Firebase',
        extractQueryTokens('Firebase Киї'),
      ),
    ).toBe(true);
    expect(
      matchesAllQueryTokens(
        'Львів',
        'Firebase',
        extractQueryTokens('Firebase Киї'),
      ),
    ).toBe(false);
    expect(extractQueryTokens('я 1')).toEqual([]);
    expect(buildSearchTokens('𐐨𐐩𐐪', '')).toEqual(['𐐨𐐩𐐪', '𐐨𐐩']);
    expect(extractQueryTokens("п'єса-кава")).toEqual(['кава', 'єса']);
  });
  it('caps generated tokens at 120 to protect Firestore index limits', () => {
    const longText = Array.from(
      { length: 100 },
      (_, i) => `wordnumber${i}`,
    ).join(' ');
    const tokens = buildSearchTokens('Title', longText);
    expect(tokens.length).toBeLessThanOrEqual(120);
    expect(tokens).toContain('title');
  });

  it('extracts query terms sorted longest-first and matches multi-word queries', () => {
    const terms = extractQueryTokens('  db   Firestore  transact  ');
    expect(terms).toEqual(['firestore', 'transact', 'db']);

    expect(
      matchesAllQueryTokens(
        'Firestore DB Transactions',
        'Atomic writes',
        terms,
      ),
    ).toBe(true);
    expect(
      matchesAllQueryTokens('Firestore DB', 'No atomic writes here', terms),
    ).toBe(false);
  });
});
