import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ServerValue } from 'firebase-admin/database';
import type { FirebaseAdminService } from '../firebase/firebase-admin.service.js';
import { RealtimeService } from './realtime.service.js';

describe('RealtimeService', () => {
  let setMock: ReturnType<typeof vi.fn>;
  let updateMock: ReturnType<typeof vi.fn>;
  let removeMock: ReturnType<typeof vi.fn>;
  let refMock: ReturnType<typeof vi.fn>;
  let service: RealtimeService;

  beforeEach(() => {
    setMock = vi.fn().mockResolvedValue(undefined);
    updateMock = vi.fn().mockResolvedValue(undefined);
    removeMock = vi.fn().mockResolvedValue(undefined);
    refMock = vi.fn().mockReturnValue({
      set: setMock,
      update: updateMock,
      remove: removeMock,
    });

    const firebase = {
      database: { ref: refMock },
    } as unknown as FirebaseAdminService;

    service = new RealtimeService(firebase);
  });

  it('publishes new post signal to feed node', async () => {
    await service.publishNewPostSignal('uid-alice');

    expect(refMock).toHaveBeenCalledWith('feed');
    expect(setMock).toHaveBeenCalledWith({
      latestPostAt: ServerValue.TIMESTAMP,
      latestPostAuthorId: 'uid-alice',
    });
  });

  it('increments unread notifications for recipient', async () => {
    await service.incrementUnreadNotifications('uid-bob');

    expect(refMock).toHaveBeenCalledWith('notifications/uid-bob');
    expect(updateMock).toHaveBeenCalledWith({
      unreadCount: ServerValue.increment(1),
      lastEventAt: ServerValue.TIMESTAMP,
    });
  });

  it('resets unread notifications on markNotificationsRead', async () => {
    await service.markNotificationsRead('uid-bob');

    expect(refMock).toHaveBeenCalledWith('notifications/uid-bob');
    expect(setMock).toHaveBeenCalledWith({
      unreadCount: 0,
      lastEventAt: ServerValue.TIMESTAMP,
    });
  });

  it('removes status and notifications on cleanupUserRealtimeData', async () => {
    await service.cleanupUserRealtimeData('uid-bob');

    expect(refMock).toHaveBeenCalledWith('status/uid-bob');
    expect(refMock).toHaveBeenCalledWith('notifications/uid-bob');
    expect(removeMock).toHaveBeenCalledTimes(2);
  });

  it('no-ops gracefully when database is not configured', async () => {
    const disabledService = new RealtimeService({
      database: null,
    } as unknown as FirebaseAdminService);

    await expect(
      disabledService.publishNewPostSignal('uid-alice'),
    ).resolves.toBeUndefined();
    await expect(
      disabledService.incrementUnreadNotifications('uid-bob'),
    ).resolves.toBeUndefined();
    await expect(
      disabledService.markNotificationsRead('uid-bob'),
    ).resolves.toBeUndefined();
    await expect(
      disabledService.cleanupUserRealtimeData('uid-bob'),
    ).resolves.toBeUndefined();
  });

  it('swallows RTDB errors without throwing to callers', async () => {
    setMock.mockRejectedValueOnce(new Error('RTDB unavailable'));
    updateMock.mockRejectedValueOnce(new Error('RTDB unavailable'));
    removeMock.mockRejectedValueOnce(new Error('RTDB unavailable'));

    await expect(
      service.publishNewPostSignal('uid-alice'),
    ).resolves.toBeUndefined();
    await expect(
      service.incrementUnreadNotifications('uid-bob'),
    ).resolves.toBeUndefined();
    await expect(
      service.cleanupUserRealtimeData('uid-bob'),
    ).resolves.toBeUndefined();
  });
});
