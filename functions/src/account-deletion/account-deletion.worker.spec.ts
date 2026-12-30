import { describe, expect, it, vi } from 'vitest';
import type { RealtimeService } from '../realtime/realtime.service.js';
import type { AlgoliaService } from '../search/algolia.service.js';
import type { UsersRepository } from '../users/users.repository.js';
import type { AccountDeletionQueue } from './account-deletion.queue.js';
import type {
  AccountDeletionRepository,
  Claim,
  Stage,
} from './account-deletion.repository.js';
import { AccountDeletionWorker } from './account-deletion.worker.js';

function setup(stage: Stage) {
  const claim: Claim = { uid: 'alice', owner: 'task', stage };
  const jobs = {
    claim: vi.fn().mockResolvedValue(claim),
    release: vi.fn().mockResolvedValue('reactions'),
  };
  const queue = { enqueue: vi.fn() };
  const users = {
    cleanupUserReactions: vi.fn(),
    cleanupUserComments: vi.fn(),
    disableAndRevokeAuthUser: vi.fn(),
    cleanupStorage: vi.fn(),
  };
  const realtime = {
    setDeletionMarker: vi.fn(),
    cleanupUserRealtimeData: vi.fn(),
    removeTypingPage: vi.fn(),
  };
  const algolia = {
    partialUpdateHotScore: vi.fn(),
    deletePostsByAuthor: vi.fn(),
  };
  const worker = new AccountDeletionWorker(
    jobs as unknown as AccountDeletionRepository,
    queue as unknown as AccountDeletionQueue,
    users as unknown as UsersRepository,
    realtime as unknown as RealtimeService,
    algolia as unknown as AlgoliaService,
  );
  return { claim, worker, jobs, queue, users, realtime, algolia };
}

describe('AccountDeletionWorker', () => {
  it.each([
    'comments',
    'reactions',
    'final_comments',
    'final_reactions',
  ] as const)('flushes committed scores on a failed %s page', async stage => {
    const { users, worker, algolia } = setup(stage);
    const cleanup = stage.endsWith('comments')
      ? users.cleanupUserComments
      : users.cleanupUserReactions;
    cleanup.mockImplementation((_uid: string, scores: Map<string, number>) => {
      scores.set('post', 1);
      scores.set('post', 2);
      throw new Error('offline');
    });
    await expect(worker.process('alice')).rejects.toThrow('offline');
    expect(algolia.partialUpdateHotScore).toHaveBeenCalledExactlyOnceWith(
      'post',
      2,
    );
  });
  it('requires the realtime marker before disabling Auth', async () => {
    const { worker, realtime, users, jobs, claim } = setup('disable_auth');
    const failure = new Error('offline');
    realtime.setDeletionMarker.mockRejectedValue(failure);
    await expect(worker.process('alice')).rejects.toBe(failure);
    expect(users.disableAndRevokeAuthUser).not.toHaveBeenCalled();
    expect(jobs.release).toHaveBeenCalledWith(claim, 'retry', failure);
  });
  it.each(['disable_auth', 'storage', 'algolia', 'final_realtime'] as const)(
    'retries a failed %s page without advancing',
    async stage => {
      const { worker, jobs, queue, users, claim, realtime, algolia } =
        setup(stage);
      const failure = new Error('provider failed');
      const action = {
        disable_auth: users.disableAndRevokeAuthUser,
        storage: users.cleanupStorage,
        algolia: algolia.deletePostsByAuthor,
        final_realtime: realtime.cleanupUserRealtimeData,
      }[stage];
      action.mockRejectedValue(failure);
      await expect(worker.process('alice')).rejects.toBe(failure);
      expect(jobs.release).toHaveBeenCalledWith(claim, 'retry', failure);
      expect(queue.enqueue).not.toHaveBeenCalled();
      expect(realtime.setDeletionMarker).not.toHaveBeenCalledWith(
        'alice',
        false,
      );
    },
  );
  it('keeps the marker through the last typing page', async () => {
    const { worker, realtime, jobs, claim } = setup('final_realtime');
    realtime.removeTypingPage
      .mockResolvedValueOnce('post-50')
      .mockResolvedValueOnce(null);
    await worker.process('alice');
    expect(realtime.setDeletionMarker).not.toHaveBeenCalled();
    expect(jobs.release).toHaveBeenCalledWith(claim, 'more');
    jobs.release.mockResolvedValueOnce('done');
    await worker.process('alice');
    expect(realtime.removeTypingPage).toHaveBeenLastCalledWith(
      'alice',
      'post-50',
    );
    expect(realtime.setDeletionMarker).toHaveBeenCalledWith('alice', false);
  });
  it('preserves the committed checkpoint if continuation dispatch fails', async () => {
    const { worker, jobs, claim, queue } = setup('disable_auth');
    queue.enqueue.mockRejectedValue(new Error('dispatch failed'));
    await expect(worker.process('alice')).rejects.toThrow('dispatch failed');
    expect(jobs.release).toHaveBeenCalledExactlyOnceWith(claim, 'advance');
  });
});
