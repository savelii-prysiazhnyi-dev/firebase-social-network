import { NotFoundException } from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';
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
    removeReactionTransactional: ReturnType<typeof vi.fn>;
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
      removeReactionTransactional: vi.fn(),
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

  it('delegates removeReaction and propagates NotFoundException', async () => {
    repo.removeReactionTransactional.mockRejectedValueOnce(
      new NotFoundException('Post not found'),
    );

    await expect(
      service.removeReaction(makeUser(), 'missing-post'),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(repo.removeReactionTransactional).toHaveBeenCalledWith(
      'missing-post',
      'uid-alice',
    );
  });
});
