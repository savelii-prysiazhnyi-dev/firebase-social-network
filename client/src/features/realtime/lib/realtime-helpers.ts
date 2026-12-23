import { formatRelativeTime } from '../../posts/lib/format-relative-time';

export type PresenceState = 'online' | 'offline';

export interface TypingEntry {
  displayName: string;
  updatedAt: number;
}

export const TYPING_STALE_MS = 10_000;
export const MAX_VALID_EPOCH_MS = 8.64e15;

export function isValidEpochMs(value: unknown): value is number {
  return (
    typeof value === 'number' &&
    Number.isFinite(value) &&
    value >= 0 &&
    value <= MAX_VALID_EPOCH_MS
  );
}

export function formatPresenceLabel(
  state: PresenceState | null,
  lastChanged: number | null,
): string | null {
  if (state === 'online') {
    return 'Online';
  }
  if (state === 'offline' && isValidEpochMs(lastChanged)) {
    const iso = new Date(lastChanged).toISOString();
    return `Last seen ${formatRelativeTime(iso)}`;
  }
  return null;
}

export function filterActiveTypers(
  entries: Record<string, unknown> | null | undefined,
  selfUid: string | null,
  nowMs: number = Date.now(),
): string[] {
  if (!entries || typeof entries !== 'object') {
    return [];
  }

  const names: string[] = [];
  for (const [uid, raw] of Object.entries(entries)) {
    if (uid === selfUid || !raw || typeof raw !== 'object') {
      continue;
    }
    const candidate = raw as Partial<TypingEntry>;
    if (
      typeof candidate.displayName !== 'string' ||
      !candidate.displayName.trim() ||
      typeof candidate.updatedAt !== 'number'
    ) {
      continue;
    }
    if (nowMs - candidate.updatedAt > TYPING_STALE_MS) {
      continue;
    }
    names.push(candidate.displayName.trim());
  }

  return names;
}

export function formatTypingLabel(names: string[]): string | null {
  if (names.length === 0) return null;
  if (names.length === 1) {
    return `${names[0]} is writing a comment...`;
  }
  if (names.length === 2) {
    return `${names[0]} and ${names[1]} are writing comments...`;
  }
  const rest = names.length - 2;
  return `${names[0]}, ${names[1]}, and ${rest} ${rest === 1 ? 'other' : 'others'} are writing comments...`;
}

export function formatUnreadBadge(count: number): string | null {
  if (!Number.isFinite(count) || count <= 0) {
    return null;
  }
  return count > 99 ? '99+' : String(Math.floor(count));
}

export function formatNotificationAction(
  type: 'like' | 'dislike' | 'comment' | 'reply',
): string {
  switch (type) {
    case 'like':
      return 'liked your post';
    case 'dislike':
      return 'disliked your post';
    case 'comment':
      return 'commented on your post';
    case 'reply':
      return 'replied to your comment on';
  }
}
