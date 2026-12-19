import { describe, expect, it } from 'vitest';
import { computeHotScore } from './hot-score.util.js';

describe('computeHotScore', () => {
  const baseTime = Date.UTC(2026, 0, 1, 12, 0, 0);

  it('ranks newer posts higher when engagement is equal', () => {
    const older = computeHotScore({
      likesCount: 0,
      commentsCount: 0,
      dislikesCount: 0,
      createdAtMs: baseTime,
    });
    const newer = computeHotScore({
      likesCount: 0,
      commentsCount: 0,
      dislikesCount: 0,
      createdAtMs: baseTime + 60_000,
    });
    expect(newer).toBeGreaterThan(older);
  });

  it('weights comments twice as strongly as likes', () => {
    const withLikes = computeHotScore({
      likesCount: 5,
      commentsCount: 0,
      dislikesCount: 0,
      createdAtMs: baseTime,
    });
    const withComments = computeHotScore({
      likesCount: 0,
      commentsCount: 5,
      dislikesCount: 0,
      createdAtMs: baseTime,
    });
    expect(withComments).toBeGreaterThan(withLikes);
  });

  it('clamps negative net engagement to 1 so log10 never returns NaN', () => {
    const score = computeHotScore({
      likesCount: 0,
      commentsCount: 0,
      dislikesCount: 50,
      createdAtMs: baseTime,
    });
    expect(Number.isFinite(score)).toBe(true);
    expect(score).toBeCloseTo(baseTime / 1000 / 45_000, 6);
  });
});
