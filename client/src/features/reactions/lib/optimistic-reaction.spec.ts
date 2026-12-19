import { describe, expect, it } from 'vitest';
import type { Post } from '../../posts/types';
import {
  applyOptimisticReaction,
  resolveNextReaction,
} from './optimistic-reaction';

function makePost(overrides: Partial<Post> = {}): Post {
  return {
    id: 'post-1',
    authorId: 'uid-1',
    author: { uid: 'uid-1', displayName: 'Alice', photoURL: null },
    title: 'Hello',
    text: 'World',
    photoURL: null,
    photoStoragePath: null,
    likesCount: 2,
    dislikesCount: 1,
    commentsCount: 0,
    hotScore: 39000,
    myReaction: null,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  };
}

describe('optimistic reaction helpers', () => {
  it('toggles off when clicking the already active reaction', () => {
    expect(resolveNextReaction('like', 'like')).toBeNull();
    expect(resolveNextReaction('dislike', 'dislike')).toBeNull();
    expect(resolveNextReaction(null, 'like')).toBe('like');
    expect(resolveNextReaction('like', 'dislike')).toBe('dislike');
  });

  it('computes exact counts across add, switch, and remove transitions', () => {
    const initial = makePost();

    const liked = applyOptimisticReaction(initial, 'like');
    expect(liked.myReaction).toBe('like');
    expect(liked.likesCount).toBe(3);
    expect(liked.dislikesCount).toBe(1);

    const switched = applyOptimisticReaction(liked, 'dislike');
    expect(switched.myReaction).toBe('dislike');
    expect(switched.likesCount).toBe(2);
    expect(switched.dislikesCount).toBe(2);

    const cleared = applyOptimisticReaction(switched, null);
    expect(cleared.myReaction).toBeNull();
    expect(cleared.likesCount).toBe(2);
    expect(cleared.dislikesCount).toBe(1);
  });

  it('never allows counts to drop below zero', () => {
    const edge = makePost({ likesCount: 0, myReaction: 'like' });
    const cleared = applyOptimisticReaction(edge, null);
    expect(cleared.likesCount).toBe(0);
  });
});
