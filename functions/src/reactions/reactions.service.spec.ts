import { beforeEach, describe, expect, it, vi } from 'vitest';
import { RepositoryError } from '../common/errors/repository-error.js';
import type { AuthenticatedUser } from '../common/types/authenticated-user.type.js';
import type { NotificationsService } from '../realtime/notifications.service.js';
import type { AlgoliaService } from '../search/algolia.service.js';
import type { ReactionsRepository } from './reactions.repository.js';
import { ReactionsService } from './reactions.service.js';

function makeUser(uid = 'uid-alice'): AuthenticatedUser {
  return {
    uid,
    email: `${uid}@example.com`,
    emailVerified: true,
    phoneNumber: null,
    isVerified: true,
    displayName: 'Alice',
    photoURL: null,
    signInProvider: 'password',
    authTime: Math.floor(Date.now() / 1000),
  };
}

describe('ReactionsService', () => {
  let repo: {
    setReactionTransactional: ReturnType<typeof vi.fn>;
  };
  let notifications: {
    notify: ReturnType<typeof vi.fn>;
  };
  let algolia: {
    partialUpdateHotScore: ReturnType<typeof vi.fn>;
  };
  let service: ReactionsService;

  beforeEach(() => {
    repo = {
      setReactionTransactional: vi.fn(),
    };
    notifications = {
      notify: vi.fn().mockResolvedValue(undefined),
    };
    algolia = {
      partialUpdateHotScore: vi.fn().mockResolvedValue(undefined),
    };
    service = new ReactionsService(
      repo as unknown as ReactionsRepository,
      notifications as unknown as NotificationsService,
      algolia as unknown as AlgoliaService,
    );
  });

  it('delegates setReaction and notifies post author when reacting to another user post', async () => {
    const expected = {
      postId: 'post-1',
      myReaction: 'like' as const,
      likesCount: 1,
      dislikesCount: 0,
      hotScore: 39000,
    };
    repo.setReactionTransactional.mockResolvedValue({
      response: expected,
      postAuthorId: 'uid-bob',
      postTitle: 'Hello world',
      changed: true,
    });

    const res = await service.setReaction(makeUser('uid-alice'), 'post-1', {
      type: 'like',
    });

    expect(res).toEqual(expected);
    expect(repo.setReactionTransactional).toHaveBeenCalledWith(
      'post-1',
      'uid-alice',
      'like',
    );
    expect(notifications.notify).toHaveBeenCalledWith({
      recipientUid: 'uid-bob',
      actorId: 'uid-alice',
      type: 'like',
      postId: 'post-1',
      postTitle: 'Hello world',
    });
  });

  it('does not self-notify or notify on idempotent reaction repeats', async () => {
    const expected = {
      postId: 'post-1',
      myReaction: 'like' as const,
      likesCount: 1,
      dislikesCount: 0,
      hotScore: 39000,
    };
    repo.setReactionTransactional.mockResolvedValueOnce({
      response: expected,
      postAuthorId: 'uid-alice',
      postTitle: 'My own post',
      changed: true,
    });

    await service.setReaction(makeUser('uid-alice'), 'post-1', {
      type: 'like',
    });
    expect(notifications.notify).not.toHaveBeenCalled();

    repo.setReactionTransactional.mockResolvedValueOnce({
      response: expected,
      postAuthorId: 'uid-bob',
      postTitle: 'Bob post',
      changed: false,
    });

    await service.setReaction(makeUser('uid-alice'), 'post-1', {
      type: 'like',
    });
    expect(notifications.notify).not.toHaveBeenCalled();
  });

  it('publishes the committed removal score once', async () => {
    const response = {
      postId: 'p',
      likesCount: 2,
      dislikesCount: 0,
      hotScore: 42,
      myReaction: null,
    };
    for (const changed of [true, false]) {
      repo.setReactionTransactional.mockResolvedValueOnce({
        changed,
        response,
      });
      expect(await service.removeReaction(makeUser(), 'p')).toEqual(response);
    }
    expect(algolia.partialUpdateHotScore).toHaveBeenCalledExactlyOnceWith(
      'p',
      42,
    );
    expect(notifications.notify).not.toHaveBeenCalled();
  });
  it('delegates removeReaction and propagates the repository error', async () => {
    const error = new RepositoryError('post_missing');
    repo.setReactionTransactional.mockRejectedValueOnce(error);

    await expect(
      service.removeReaction(makeUser(), 'missing-post'),
    ).rejects.toBe(error);
    expect(repo.setReactionTransactional).toHaveBeenCalledWith(
      'missing-post',
      'uid-alice',
      null,
    );
  });

  it('propagates a failed reaction without sending notifications or updating search', async () => {
    const error = new RepositoryError('post_missing');
    repo.setReactionTransactional.mockRejectedValueOnce(error);

    await expect(
      service.setReaction(makeUser(), 'missing-post', { type: 'like' }),
    ).rejects.toBe(error);
    expect(notifications.notify).not.toHaveBeenCalled();
    expect(algolia.partialUpdateHotScore).not.toHaveBeenCalled();
  });
});
