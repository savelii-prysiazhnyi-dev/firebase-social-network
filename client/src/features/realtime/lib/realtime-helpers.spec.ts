import { describe, expect, it } from 'vitest';
import {
  filterActiveTypers,
  formatNotificationAction,
  formatPresenceLabel,
  formatTypingLabel,
  formatUnreadBadge,
} from './realtime-helpers';

describe('realtime-helpers', () => {
  it('formats online and offline presence labels and ignores out-of-range timestamps', () => {
    expect(formatPresenceLabel('online', Date.now())).toBe('Online');
    expect(formatPresenceLabel('offline', Date.now() - 120_000)).toMatch(
      /^Last seen /,
    );
    expect(formatPresenceLabel('offline', 9e15)).toBeNull();
    expect(formatPresenceLabel('offline', -1)).toBeNull();
    expect(formatPresenceLabel('offline', Number.NaN)).toBeNull();
    expect(formatPresenceLabel(null, null)).toBeNull();
  });

  it('filters out self, malformed, and stale typing entries', () => {
    const now = 1_760_000_000_000;
    const entries = {
      'uid-self': { displayName: 'Me', updatedAt: now - 1_000 },
      'uid-alice': { displayName: 'Alice', updatedAt: now - 2_000 },
      'uid-stale': { displayName: 'Old', updatedAt: now - 15_000 },
      'uid-bad': { displayName: '', updatedAt: now - 500 },
    };

    expect(filterActiveTypers(entries, 'uid-self', now)).toEqual(['Alice']);
    expect(filterActiveTypers(null, 'uid-self', now)).toEqual([]);
  });

  it('formats typing labels for 0, 1, 2, and 3+ typers', () => {
    expect(formatTypingLabel([])).toBeNull();
    expect(formatTypingLabel(['Alice'])).toBe('Alice is writing a comment...');
    expect(formatTypingLabel(['Alice', 'Bob'])).toBe(
      'Alice and Bob are writing comments...',
    );
    expect(formatTypingLabel(['Alice', 'Bob', 'Carol'])).toBe(
      'Alice, Bob, and 1 other are writing comments...',
    );
    expect(formatTypingLabel(['Alice', 'Bob', 'Carol', 'Dave'])).toBe(
      'Alice, Bob, and 2 others are writing comments...',
    );
  });

  it('formats unread badge counts with 99+ cap', () => {
    expect(formatUnreadBadge(0)).toBeNull();
    expect(formatUnreadBadge(-1)).toBeNull();
    expect(formatUnreadBadge(5)).toBe('5');
    expect(formatUnreadBadge(99)).toBe('99');
    expect(formatUnreadBadge(120)).toBe('99+');
  });

  it('formats notification action labels for all notification types', () => {
    expect(formatNotificationAction('like')).toBe('liked your post');
    expect(formatNotificationAction('dislike')).toBe('disliked your post');
    expect(formatNotificationAction('comment')).toBe('commented on your post');
    expect(formatNotificationAction('reply')).toBe(
      'replied to your comment on',
    );
  });
});
