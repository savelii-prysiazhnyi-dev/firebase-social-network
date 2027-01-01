import { BadRequestException } from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const saveObjectMock = vi.fn();
const deleteObjectMock = vi.fn();
const deleteByMock = vi.fn();
const searchSingleIndexMock = vi.fn();

vi.mock('algoliasearch', () => ({
  algoliasearch: vi.fn(() => ({
    saveObject: saveObjectMock,
    deleteObject: deleteObjectMock,
    deleteBy: deleteByMock,
    waitForTask: vi.fn(),
    searchSingleIndex: searchSingleIndexMock,
  })),
}));

import { AlgoliaService } from './algolia.service.js';

describe('AlgoliaService', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('disables itself cleanly when credentials are missing', async () => {
    const service = new AlgoliaService({
      appId: undefined,
      apiKey: undefined,
      indexName: 'chirp_posts',
    });

    expect(service.isEnabled()).toBe(false);
    await expect(
      service.searchPosts({ query: 'firebase', limit: 20 }),
    ).resolves.toBeNull();
    await expect(
      service.upsertPost({
        objectID: 'p1',
        authorId: 'u1',
        title: 't',
        text: 'b',
        hotScore: 1,
        createdAtMs: 1,
      }),
    ).resolves.toBeUndefined();
    expect(saveObjectMock).not.toHaveBeenCalled();
  });

  it('indexes, searches with pagination cursors, and deletes posts when configured', async () => {
    const service = new AlgoliaService({
      appId: 'APP_ID',
      apiKey: 'TEST_KEY',
      indexName: 'chirp_posts',
    });

    expect(service.isEnabled()).toBe(true);

    await service.upsertPost({
      objectID: 'post-1',
      authorId: 'uid-alice',
      title: 'Hello Algolia',
      text: 'Full-text search',
      hotScore: 100,
      createdAtMs: 1_760_000_000_000,
    });
    expect(saveObjectMock).toHaveBeenCalledWith({
      indexName: 'chirp_posts',
      body: expect.objectContaining({ objectID: 'post-1' }) as unknown,
    });

    searchSingleIndexMock.mockResolvedValueOnce({
      hits: [{ objectID: 'post-1' }, { objectID: 'post-2' }],
      nbPages: 2,
    });

    const page0 = await service.searchPosts({ query: 'algolia', limit: 2 });
    expect(page0?.postIds).toEqual(['post-1', 'post-2']);
    expect(page0?.nextCursor).toBeTruthy();
    expect(service.decodeCursor(page0!.nextCursor!)).toBe(1);

    await service.deletePost('post-1');
    expect(deleteObjectMock).toHaveBeenCalledWith({
      indexName: 'chirp_posts',
      objectID: 'post-1',
    });

    deleteByMock.mockResolvedValueOnce({ taskID: 1 });
    await service.deletePostsByAuthor('uid-alice');
    expect(deleteByMock).toHaveBeenCalledWith({
      indexName: 'chirp_posts',
      deleteByParams: { filters: 'authorId:"uid-alice"' },
    });
  });

  it('rejects tampered cursors with BadRequestException and falls back to null on search errors', async () => {
    const service = new AlgoliaService({
      appId: 'APP_ID',
      apiKey: 'TEST_KEY',
      indexName: 'chirp_posts',
    });

    expect(() => service.decodeCursor('not-valid-base64')).toThrow(
      BadRequestException,
    );

    searchSingleIndexMock.mockRejectedValueOnce(new Error('Algolia timeout'));
    await expect(
      service.searchPosts({ query: 'firebase', limit: 10 }),
    ).resolves.toBeNull();
  });

  it.each([
    ['relevant', 'custom', 'text-match'],
    ['hot', 'custom_trending', 'popular'],
    ['latest', 'custom_latest', 'recent'],
  ] as const)(
    'routes %s and binds continuation to its order',
    async (sort, indexName, first) => {
      const service = new AlgoliaService({
        appId: 'APP',
        apiKey: 'TEST',
        indexName: 'custom',
      });
      searchSingleIndexMock.mockResolvedValue({
        hits: [{ objectID: first }],
        nbPages: 2,
      });
      const page = await service.searchPosts({ query: 'test', sort, limit: 1 });
      expect(page?.postIds).toEqual([first]);
      expect(searchSingleIndexMock).toHaveBeenCalledWith(
        expect.objectContaining({ indexName }),
      );
      const cursor = page!.nextCursor!;
      expect(service.isAlgoliaCursor(cursor, sort)).toBe(true);
      expect(service.decodeCursor(cursor, sort)).toBe(1);
      expect(() =>
        service.isAlgoliaCursor(cursor, sort === 'hot' ? 'latest' : 'hot'),
      ).toThrow(BadRequestException);
    },
  );

  it('only accepts legacy pages for Relevant', () => {
    const service = new AlgoliaService({
      appId: 'APP',
      apiKey: 'TEST',
      indexName: 'custom',
    });
    const legacy = Buffer.from(
      JSON.stringify({ mode: 'algolia', page: 3 }),
    ).toString('base64url');
    expect(service.decodeCursor(legacy, 'relevant')).toBe(3);
    expect(() => service.decodeCursor(legacy, 'latest')).toThrow(
      BadRequestException,
    );
  });
});
