import {
  BadRequestException,
  ForbiddenException,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { AuthenticatedUser } from '../common/types/authenticated-user.type.js';
import type { PostRecord, PostsRepository } from './posts.repository.js';
import type { RealtimeService } from '../realtime/realtime.service.js';
import type { AlgoliaService } from '../search/algolia.service.js';
import { PostsService } from './posts.service.js';

function makeUser(
  overrides: Partial<AuthenticatedUser> = {},
): AuthenticatedUser {
  return {
    uid: 'uid-alice',
    email: 'alice@example.com',
    emailVerified: true,
    phoneNumber: null,
    isVerified: true,
    displayName: 'Alice',
    photoURL: null,
    signInProvider: 'password',
    authTime: Math.floor(Date.now() / 1000),
    ...overrides,
  };
}

function makeRecord(overrides: Partial<PostRecord> = {}): PostRecord {
  return {
    id: 'post-12345678',
    authorId: 'uid-alice',
    title: 'Hello Chirp',
    text: 'First post!',
    photoURL: null,
    photoStoragePath: null,
    likesCount: 0,
    dislikesCount: 0,
    commentsCount: 0,
    hotScore: 39000,
    createdAtMs: 1_760_000_000_000,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  };
}

describe('PostsService', () => {
  let repo: {
    generateId: ReturnType<typeof vi.fn>;
    create: ReturnType<typeof vi.fn>;
    findById: ReturnType<typeof vi.fn>;
    findByIds: ReturnType<typeof vi.fn>;
    update: ReturnType<typeof vi.fn>;
    findFeed: ReturnType<typeof vi.fn>;
    findByAuthor: ReturnType<typeof vi.fn>;
    findAuthorsByUids: ReturnType<typeof vi.fn>;
    findUserReactionsForPosts: ReturnType<typeof vi.fn>;
    deletePostCascade: ReturnType<typeof vi.fn>;
    deleteStorageObject: ReturnType<typeof vi.fn>;
  };
  let realtime: {
    publishNewPostSignal: ReturnType<typeof vi.fn>;
    cleanupPostRealtimeData: ReturnType<typeof vi.fn>;
  };
  let algolia: {
    isEnabled: ReturnType<typeof vi.fn>;
    upsertPost: ReturnType<typeof vi.fn>;
    deletePost: ReturnType<typeof vi.fn>;
    searchPosts: ReturnType<typeof vi.fn>;
    isAlgoliaCursor: ReturnType<typeof vi.fn>;
  };
  let service: PostsService;

  beforeEach(() => {
    repo = {
      generateId: vi.fn().mockReturnValue('generated-post-id'),
      create: vi.fn(),
      findById: vi.fn(),
      findByIds: vi.fn().mockResolvedValue([]),
      update: vi.fn(),
      findFeed: vi.fn(),
      findByAuthor: vi.fn(),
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
      findUserReactionsForPosts: vi.fn().mockResolvedValue(new Map()),
      deletePostCascade: vi.fn().mockResolvedValue(undefined),
      deleteStorageObject: vi.fn().mockResolvedValue(undefined),
    };
    realtime = {
      publishNewPostSignal: vi.fn().mockResolvedValue(undefined),
      cleanupPostRealtimeData: vi.fn().mockResolvedValue(undefined),
    };
    algolia = {
      isEnabled: vi.fn().mockReturnValue(false),
      upsertPost: vi.fn().mockResolvedValue(undefined),
      deletePost: vi.fn().mockResolvedValue(undefined),
      searchPosts: vi.fn().mockResolvedValue(null),
      isAlgoliaCursor: vi.fn().mockReturnValue(false),
    };
    service = new PostsService(
      repo as unknown as PostsRepository,
      realtime as unknown as RealtimeService,
      algolia as unknown as AlgoliaService,
      {
        projectId: 'demo',
        storageBucket: 'demo.appspot.com',
        databaseURL: undefined,
      },
    );
  });

  it('creates a post with valid photoStoragePath and hydrates author', async () => {
    const storagePath = 'posts/uid-alice/post-custom-1/pic.jpg';
    const validPhotoUrl = `https://firebasestorage.googleapis.com/v0/b/demo.appspot.com/o/${encodeURIComponent(storagePath)}?alt=media`;
    const record = makeRecord({
      id: 'post-custom-1',
      photoURL: validPhotoUrl,
      photoStoragePath: storagePath,
    });
    repo.create.mockResolvedValue(record);

    const res = await service.createPost(makeUser(), {
      id: 'post-custom-1',
      title: 'Hello Chirp',
      text: 'First post!',
      photoURL: validPhotoUrl,
      photoStoragePath: storagePath,
    });

    expect(res.id).toBe('post-custom-1');
    expect(res.author.displayName).toBe('Alice');
    expect(res.myReaction).toBeNull();
    expect(repo.create).toHaveBeenCalledTimes(1);
    expect(realtime.publishNewPostSignal).toHaveBeenCalledWith('uid-alice');
  });

  it('rejects cross-user, mismatched postId, or untrusted photoURL on create', async () => {
    const validPhotoUrl =
      'https://firebasestorage.googleapis.com/v0/b/demo.appspot.com/o/pic.jpg';

    await expect(
      service.createPost(makeUser(), {
        id: 'post-custom-1',
        title: 'Bad path',
        text: 'Trying another user path',
        photoURL: validPhotoUrl,
        photoStoragePath: 'posts/uid-bob/post-custom-1/pic.jpg',
      }),
    ).rejects.toBeInstanceOf(BadRequestException);

    await expect(
      service.createPost(makeUser(), {
        id: 'post-custom-1',
        title: 'Bad path',
        text: 'Trying path traversal',
        photoURL: validPhotoUrl,
        photoStoragePath: 'posts/uid-alice/post-custom-1/../evil.jpg',
      }),
    ).rejects.toBeInstanceOf(BadRequestException);

    await expect(
      service.createPost(makeUser(), {
        id: 'post-custom-1',
        title: 'Bad URL',
        text: 'Trying external tracker URL',
        photoURL: 'https://evil-tracker.example.com/pixel.png',
        photoStoragePath: 'posts/uid-alice/post-custom-1/pic.png',
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('forbids editing another user post', async () => {
    repo.findById.mockResolvedValue(makeRecord({ authorId: 'uid-bob' }));

    await expect(
      service.updatePost(makeUser(), 'post-12345678', { title: 'Hacked' }),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('deletes replaced storage photo on update', async () => {
    const oldPath = 'posts/uid-alice/post-12345678/old.jpg';
    const newPath = 'posts/uid-alice/post-12345678/new.jpg';
    const oldUrl = `https://firebasestorage.googleapis.com/v0/b/demo.appspot.com/o/${encodeURIComponent(oldPath)}?alt=media`;
    const newUrl = `https://firebasestorage.googleapis.com/v0/b/demo.appspot.com/o/${encodeURIComponent(newPath)}?alt=media`;
    const existing = makeRecord({
      photoURL: oldUrl,
      photoStoragePath: oldPath,
    });
    const updated = makeRecord({
      photoURL: newUrl,
      photoStoragePath: newPath,
    });
    repo.findById.mockResolvedValue(existing);
    repo.update.mockResolvedValue(updated);

    const res = await service.updatePost(makeUser(), existing.id, {
      photoURL: newUrl,
      photoStoragePath: newPath,
    });

    expect(res.photoStoragePath).toBe('posts/uid-alice/post-12345678/new.jpg');
    expect(repo.deleteStorageObject).toHaveBeenCalledWith(
      'posts/uid-alice/post-12345678/old.jpg',
    );
  });

  it('forbids deleting another user post and throws 404 when missing', async () => {
    repo.findById.mockResolvedValueOnce(null);
    await expect(
      service.deletePost(makeUser(), 'missing-id'),
    ).rejects.toBeInstanceOf(NotFoundException);

    repo.findById.mockResolvedValueOnce(makeRecord({ authorId: 'uid-bob' }));
    await expect(
      service.deletePost(makeUser(), 'post-12345678'),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('cascades delete with photoStoragePath for owner', async () => {
    const existing = makeRecord({
      photoStoragePath: 'posts/uid-alice/post-12345678/pic.jpg',
    });
    repo.findById.mockResolvedValue(existing);

    await service.deletePost(makeUser(), existing.id);

    expect(repo.deletePostCascade).toHaveBeenCalledWith(
      existing.id,
      'posts/uid-alice/post-12345678/pic.jpg',
    );
  });

  it('hydrates myReaction on feed when currentUser is provided and skips lookup for guests', async () => {
    const rec = makeRecord({ id: 'post-liked' });
    repo.findFeed.mockResolvedValue({ items: [rec], nextCursor: null });
    repo.findUserReactionsForPosts.mockResolvedValue(
      new Map([['post-liked', 'like']]),
    );

    const guestPage = await service.listFeed({ sort: 'hot', limit: 20 });
    expect(guestPage.items[0].myReaction).toBeNull();
    expect(repo.findUserReactionsForPosts).not.toHaveBeenCalled();

    const authedPage = await service.listFeed(
      { sort: 'hot', limit: 20 },
      makeUser(),
    );
    expect(authedPage.items[0].myReaction).toBe('like');
    expect(repo.findUserReactionsForPosts).toHaveBeenCalledWith(
      ['post-liked'],
      'uid-alice',
    );
  });

  it.each(['hot', 'latest', 'relevant'] as const)(
    'passes %s through to Algolia and uses the corresponding Firestore order',
    async searchSort => {
      algolia.isEnabled.mockReturnValue(true);
      algolia.searchPosts.mockResolvedValue(null);
      repo.findFeed.mockResolvedValue({ items: [], nextCursor: null });
      await service.listFeed({
        q: 'test',
        sort: 'latest',
        searchSort,
        limit: 1,
      });
      expect(algolia.searchPosts).toHaveBeenCalledWith(
        expect.objectContaining({ sort: searchSort }),
      );
      expect(repo.findFeed).toHaveBeenCalledWith(
        expect.objectContaining({
          sort: searchSort === 'latest' ? 'latest' : 'hot',
        }),
      );
    },
  );
  it('sticks with Firestore on recovery and never sends Algolia cursors to Firestore', async () => {
    algolia.isEnabled.mockReturnValue(true);
    repo.findFeed.mockResolvedValue({ items: [], nextCursor: null });
    const query = {
      sort: 'hot' as const,
      limit: 20,
      q: 'query',
      cursor: 'firestore',
    };
    await service.listFeed(query);
    expect(repo.findFeed).toHaveBeenCalledWith(query);
    expect(algolia.searchPosts).not.toHaveBeenCalled();
    algolia.isEnabled.mockReturnValue(false);
    algolia.isAlgoliaCursor.mockReturnValue(true);
    await expect(
      service.listFeed({ ...query, cursor: 'algolia' }),
    ).rejects.toBeInstanceOf(ServiceUnavailableException);
    expect(repo.findFeed).toHaveBeenCalledTimes(1);
  });
  it('uses Algolia search when enabled and falls back to Firestore when Algolia returns null', async () => {
    const rec = makeRecord({ id: 'post-algolia-1', title: 'Algolia hit' });
    algolia.isEnabled.mockReturnValue(true);
    algolia.searchPosts.mockResolvedValueOnce({
      postIds: ['post-algolia-1'],
      nextCursor: 'cursor-next',
    });
    repo.findByIds.mockResolvedValueOnce([rec]);

    const res = await service.listFeed({
      sort: 'hot',
      limit: 10,
      q: 'algolia',
    });
    expect(res.items[0].id).toBe('post-algolia-1');
    expect(res.nextCursor).toBe('cursor-next');
    expect(repo.findFeed).not.toHaveBeenCalled();

    // Fallback when Algolia returns null on page 1
    algolia.searchPosts.mockResolvedValueOnce(null);
    repo.findFeed.mockResolvedValueOnce({ items: [rec], nextCursor: null });
    const fallback = await service.listFeed({
      sort: 'hot',
      limit: 10,
      q: 'algolia',
    });
    expect(fallback.items[0].id).toBe('post-algolia-1');
    expect(repo.findFeed).toHaveBeenCalledTimes(1);

    // Throws 503 instead of 400 when Algolia fails mid-pagination with an Algolia cursor
    algolia.searchPosts.mockResolvedValueOnce(null);
    algolia.isAlgoliaCursor.mockReturnValueOnce(true);
    await expect(
      service.listFeed({
        sort: 'hot',
        limit: 10,
        q: 'algolia',
        cursor: 'algolia-page-2-cursor',
      }),
    ).rejects.toBeInstanceOf(ServiceUnavailableException);
  });
});
