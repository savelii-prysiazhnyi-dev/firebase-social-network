import { expect, it, vi } from 'vitest';
import type { FirebaseAdminService } from '../firebase/firebase-admin.service.js';
import type { RealtimeService } from '../realtime/realtime.service.js';
import type { AccountDeletionRepository } from './account-deletion.repository.js';
import { AccountDeletionQueue } from './account-deletion.queue.js';

it('dispatches a durable job even when the initial marker write stalls', async () => {
  vi.useFakeTimers();
  try {
    const jobs = { request: vi.fn().mockResolvedValue(true) };
    const realtime = {
      setDeletionMarker: vi.fn().mockReturnValue(new Promise<void>(() => {})),
    };
    const queue = new AccountDeletionQueue(
      {} as FirebaseAdminService,
      jobs as unknown as AccountDeletionRepository,
      realtime as unknown as RealtimeService,
    );
    const dispatch = vi.spyOn(queue, 'enqueue').mockResolvedValue(undefined);
    const request = queue.request('alice');
    await vi.advanceTimersByTimeAsync(2000);
    await request;
    expect(realtime.setDeletionMarker).toHaveBeenCalledWith('alice', true);
    expect(dispatch).toHaveBeenCalledWith('alice');
  } finally {
    vi.useRealTimers();
  }
});
