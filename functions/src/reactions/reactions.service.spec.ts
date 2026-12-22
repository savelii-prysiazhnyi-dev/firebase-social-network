import { NotFoundException } from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { AuthenticatedUser } from '../common/types/authenticated-user.type.js';
import type { RealtimeService } from '../realtime/realtime.service.js';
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
  let realtime: {
    incrementUnreadNotifications: ReturnType<typeof vi.fn>;
  };
  let service: ReactionsService;

  beforeEach(() => {
    repo = {
      setReactionTransactional: vi.fn(),
      removeReactionTransactional: vi.fn(),
    };
    realtime = {
      incrementUnreadNotifications: vi.fn().mockResolvedValue(undefined),
    };
    service = new ReactionsService(
      repo as unknown as ReactionsRepository,
      realtime as unknown as RealtimeService,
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
    expect(realtime.incrementUnreadNotifications).toHaveBeenCalledWith(
      'uid-bob',
    );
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
      changed: true,
    });

    await service.setReaction(makeUser('uid-alice'), 'post-1', {
      type: 'like',
    });
    expect(realtime.incrementUnreadNotifications).not.toHaveBeenCalled();

    repo.setReactionTransactional.mockResolvedValueOnce({
      response: expected,
      postAuthorId: 'uid-bob',
      changed: false,
    });

    await service.setReaction(makeUser('uid-alice'), 'post-1', {
      type: 'like',
    });
    expect(realtime.incrementUnreadNotifications).not.toHaveBeenCalled();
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
