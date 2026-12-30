import { beforeEach, describe, expect, it, vi } from 'vitest';
import type {
  NotificationRecord,
  NotificationsRepository,
} from './notifications.repository.js';
import { NotificationsService } from './notifications.service.js';
import type { RealtimeService } from './realtime.service.js';

function makeRecord(
  overrides: Partial<NotificationRecord> = {},
): NotificationRecord {
  return {
    id: 'notif-1',
    type: 'like',
    actorId: 'uid-bob',
    postId: 'post-1',
    postTitle: 'Hello world',
    commentId: null,
    commentPreview: null,
    read: false,
    createdAtMs: 1_760_000_000_000,
    createdAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  };
}

describe('NotificationsService', () => {
  let repo: {
    create: ReturnType<typeof vi.fn>;
    findByUser: ReturnType<typeof vi.fn>;
    markAllRead: ReturnType<typeof vi.fn>;
    markOneRead: ReturnType<typeof vi.fn>;
    findActorsByUids: ReturnType<typeof vi.fn>;
  };
  let realtime: {
    incrementUnreadNotifications: ReturnType<typeof vi.fn>;
    decrementUnreadNotifications: ReturnType<typeof vi.fn>;
    markNotificationsRead: ReturnType<typeof vi.fn>;
  };
  let service: NotificationsService;

  beforeEach(() => {
    repo = {
      create: vi.fn().mockResolvedValue(true),
      findByUser: vi.fn(),
      markAllRead: vi.fn().mockResolvedValue(2),
      markOneRead: vi.fn().mockResolvedValue(true),
      findActorsByUids: vi
        .fn()
        .mockResolvedValue(
          new Map([
            ['uid-bob', { uid: 'uid-bob', displayName: 'Bob', photoURL: null }],
          ]),
        ),
    };
    realtime = {
      incrementUnreadNotifications: vi.fn().mockResolvedValue(undefined),
      decrementUnreadNotifications: vi.fn().mockResolvedValue(undefined),
      markNotificationsRead: vi.fn().mockResolvedValue(undefined),
    };
    service = new NotificationsService(
      repo as unknown as NotificationsRepository,
      realtime as unknown as RealtimeService,
    );
  });

  it('persists notification and increments RTDB counter for non-self events', async () => {
    await service.notify({
      recipientUid: 'uid-alice',
      actorId: 'uid-bob',
      type: 'like',
      postId: 'post-1',
      postTitle: 'Hello world',
    });

    expect(repo.create).toHaveBeenCalledWith({
      recipientUid: 'uid-alice',
      actorId: 'uid-bob',
      type: 'like',
      postId: 'post-1',
      postTitle: 'Hello world',
    });
    expect(realtime.incrementUnreadNotifications).toHaveBeenCalledWith(
      'uid-alice',
    );
  });

  it('ignores self-notifications', async () => {
    await service.notify({
      recipientUid: 'uid-alice',
      actorId: 'uid-alice',
      type: 'like',
      postId: 'post-1',
      postTitle: 'Hello world',
    });

    expect(repo.create).not.toHaveBeenCalled();
    expect(realtime.incrementUnreadNotifications).not.toHaveBeenCalled();
  });

  it('does not increment RTDB counter when Firestore write fails', async () => {
    repo.create.mockRejectedValueOnce(new Error('firestore offline'));

    await expect(
      service.notify({
        recipientUid: 'uid-alice',
        actorId: 'uid-bob',
        type: 'comment',
        postId: 'post-1',
        postTitle: 'Hello world',
        commentId: 'c-1',
        commentPreview: 'Nice!',
      }),
    ).resolves.toBeUndefined();

    expect(realtime.incrementUnreadNotifications).not.toHaveBeenCalled();
  });
  it('does not increment on a suppressed event', async () => {
    repo.create.mockResolvedValueOnce(false);
    await service.notify({
      recipientUid: 'alice',
      actorId: 'bob',
      postId: 'post',
      postTitle: 'title',
      type: 'dislike',
    });
    expect(realtime.incrementUnreadNotifications).not.toHaveBeenCalled();
  });

  it('lists notifications with hydrated actors and deleted-user fallback', async () => {
    repo.findByUser.mockResolvedValue({
      items: [
        makeRecord({ id: 'n-1', actorId: 'uid-bob' }),
        makeRecord({ id: 'n-2', actorId: 'uid-deleted', type: 'comment' }),
      ],
      nextCursor: 'next-cur',
    });

    const res = await service.listNotifications('uid-alice', { limit: 20 });

    expect(res.nextCursor).toBe('next-cur');
    expect(res.items).toHaveLength(2);
    expect(res.items[0].actor.displayName).toBe('Bob');
    expect(res.items[1].actor.displayName).toBe('Deleted user');
  });

  it('marks all notifications read in Firestore and RTDB', async () => {
    const res = await service.markAllRead('uid-alice');

    expect(res).toEqual({ unreadCount: 0 });
    expect(repo.markAllRead).toHaveBeenCalledWith('uid-alice');
    expect(realtime.markNotificationsRead).toHaveBeenCalledWith('uid-alice');
  });

  it('decrements RTDB counter only when markOneRead transitions an unread item', async () => {
    await service.markOneRead('uid-alice', 'notif-1');
    expect(realtime.decrementUnreadNotifications).toHaveBeenCalledWith(
      'uid-alice',
    );

    realtime.decrementUnreadNotifications.mockClear();
    repo.markOneRead.mockResolvedValueOnce(false);

    await service.markOneRead('uid-alice', 'notif-1');
    expect(realtime.decrementUnreadNotifications).not.toHaveBeenCalled();
  });
});
