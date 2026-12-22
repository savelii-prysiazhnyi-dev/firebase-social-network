import { NotFoundException } from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { AuthenticatedUser } from '../common/types/authenticated-user.type.js';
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
  };
}

describe('ReactionsService', () => {
  let repo: {
    setReactionTransactional: ReturnType<typeof vi.fn>;
    removeReactionTransactional: ReturnType<typeof vi.fn>;
  };
  let service: ReactionsService;

  beforeEach(() => {
    repo = {
      setReactionTransactional: vi.fn(),
      removeReactionTransactional: vi.fn(),
    };
    service = new ReactionsService(repo as unknown as ReactionsRepository);
  });

  it('delegates setReaction to transactional repository method', async () => {
    const expected = {
      postId: 'post-1',
      myReaction: 'like' as const,
      likesCount: 1,
      dislikesCount: 0,
      hotScore: 39000,
    };
    repo.setReactionTransactional.mockResolvedValue(expected);

    const res = await service.setReaction(makeUser(), 'post-1', {
      type: 'like',
    });

    expect(res).toEqual(expected);
    expect(repo.setReactionTransactional).toHaveBeenCalledWith(
      'post-1',
      'uid-alice',
      'like',
    );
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
