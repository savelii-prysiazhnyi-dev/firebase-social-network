import { NotFoundException } from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { AuthenticatedUser } from '../common/types/authenticated-user.type.js';
import type { NotificationsService } from '../realtime/notifications.service.js';
import type { AlgoliaService } from '../search/algolia.service.js';
import type {
  CommentRecord,
  CommentsRepository,
} from './comments.repository.js';
import { CommentsService } from './comments.service.js';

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

function makeComment(overrides: Partial<CommentRecord> = {}): CommentRecord {
  return {
    id: 'comment-1',
    postId: 'post-1',
    authorId: 'uid-alice',
    text: 'Nice post!',
    parentCommentId: null,
    repliesCount: 0,
    isEdited: false,
    isDeleted: false,
    createdAtMs: 1_760_000_000_000,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  };
}

describe('CommentsService', () => {
  let repo: {
    postExists: ReturnType<typeof vi.fn>;
    createTransactional: ReturnType<typeof vi.fn>;
    findByPost: ReturnType<typeof vi.fn>;
    updateOwned: ReturnType<typeof vi.fn>;
    deleteOwnedTransactional: ReturnType<typeof vi.fn>;
    findAuthorsByUids: ReturnType<typeof vi.fn>;
  };
  let notifications: {
    notify: ReturnType<typeof vi.fn>;
  };
  let algolia: {
    partialUpdateHotScore: ReturnType<typeof vi.fn>;
  };
  let service: CommentsService;

  beforeEach(() => {
    repo = {
      postExists: vi.fn().mockResolvedValue(true),
      createTransactional: vi.fn(),
      findByPost: vi.fn(),
      updateOwned: vi.fn(),
      deleteOwnedTransactional: vi
        .fn()
        .mockResolvedValue({ changed: true, commentsCount: 1, hotScore: 45 }),
      findAuthorsByUids: vi
        .fn()
        .mockResolvedValue(
          new Map([
            [
              'uid-alice',
              { uid: 'uid-alice', displayName: 'Alice', photoURL: null },
            ],
          ]),
        ),
    };
    notifications = {
      notify: vi.fn().mockResolvedValue(undefined),
    };
    algolia = {
      partialUpdateHotScore: vi.fn().mockResolvedValue(undefined),
    };
    service = new CommentsService(
      repo as unknown as CommentsRepository,
      notifications as unknown as NotificationsService,
      algolia as unknown as AlgoliaService,
    );
  });

  it('throws NotFoundException when listing comments for a missing post', async () => {
    repo.postExists.mockResolvedValueOnce(false);
    await expect(
      service.listComments('missing-post', { limit: 20 }),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it('hydrates active authors and redacts soft-deleted comments', async () => {
    repo.findByPost.mockResolvedValue({
      items: [
        makeComment({ id: 'c1', authorId: 'uid-alice', text: 'Visible' }),
        makeComment({
          id: 'c2',
          authorId: 'uid-bob',
          text: '[deleted]',
          isDeleted: true,
          repliesCount: 2,
        }),
      ],
      nextCursor: null,
    });

    const res = await service.listComments('post-1', { limit: 20 });
    expect(res.items).toHaveLength(2);
    expect(res.items[0].author?.displayName).toBe('Alice');
    expect(res.items[1].author).toBeNull();
    expect(res.items[1].authorId).toBe('');
    expect(res.items[1].text).toBe('[deleted]');
    expect(repo.findAuthorsByUids).toHaveBeenCalledWith(['uid-alice']);
  });

  it('creates a comment, hydrates author, and notifies unique non-self recipients', async () => {
    repo.createTransactional.mockResolvedValue({
      record: makeComment({ parentCommentId: 'parent-1' }),
      postAuthorId: 'uid-bob',
      postTitle: 'Bob Post Title',
      postHotScore: 42000,
      commentsCount: 2,
      parentCommentAuthorId: 'uid-carol',
    });

    const res = await service.createComment(makeUser('uid-alice'), 'post-1', {
      text: 'Nice post!',
      parentCommentId: 'parent-1',
    });

    expect(res.postStats).toEqual({ commentsCount: 2, hotScore: 42000 });
    expect(res.id).toBe('comment-1');
    expect(res.author?.displayName).toBe('Alice');
    expect(repo.createTransactional).toHaveBeenCalledWith({
      postId: 'post-1',
      authorId: 'uid-alice',
      text: 'Nice post!',
      parentCommentId: 'parent-1',
    });
    expect(notifications.notify).toHaveBeenCalledTimes(2);
    expect(notifications.notify).toHaveBeenCalledWith({
      recipientUid: 'uid-bob',
      actorId: 'uid-alice',
      type: 'comment',
      postId: 'post-1',
      postTitle: 'Bob Post Title',
      commentId: 'comment-1',
      commentPreview: 'Nice post!',
    });
    expect(notifications.notify).toHaveBeenCalledWith({
      recipientUid: 'uid-carol',
      actorId: 'uid-alice',
      type: 'reply',
      postId: 'post-1',
      postTitle: 'Bob Post Title',
      commentId: 'comment-1',
      commentPreview: 'Nice post!',
    });
  });

  it('delegates update and delete to repository', async () => {
    repo.updateOwned.mockResolvedValue(
      makeComment({ text: 'Edited text', isEdited: true }),
    );

    const updated = await service.updateComment(
      makeUser(),
      'post-1',
      'comment-1',
      { text: 'Edited text' },
    );
    expect(updated.isEdited).toBe(true);
    expect(updated.text).toBe('Edited text');

    expect(
      await service.deleteComment(makeUser(), 'post-1', 'comment-1'),
    ).toEqual({ postId: 'post-1', commentsCount: 1, hotScore: 45 });
    expect(algolia.partialUpdateHotScore).toHaveBeenCalledWith('post-1', 45);
    expect(repo.deleteOwnedTransactional).toHaveBeenCalledWith({
      postId: 'post-1',
      commentId: 'comment-1',
      authorId: 'uid-alice',
    });
  });
});
