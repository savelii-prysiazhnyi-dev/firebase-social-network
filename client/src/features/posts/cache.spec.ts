import { InfiniteQueryObserver, QueryClient } from '@tanstack/react-query';
import { expect, it, vi } from 'vitest';
import { beginPostWrite, nextCursor, patchPosts, visiblePosts } from './cache';
import type { Post, PaginatedPostsResponse } from './types';

function post(id: string, hotScore: number) {
  return { id, hotScore } as Post;
}

it('retains positions and server cursors while an append races a score update', async () => {
  const client = new QueryClient();
  const queryKey = ['posts', 'alice', 'feed', 'hot', '', 20];
  const first = {
    items: [post('A', 100), post('B', 90), post('C', 80)],
    nextCursor: '80-C',
  };
  let deliver!: (page: PaginatedPostsResponse) => void;
  const pending = new Promise<PaginatedPostsResponse>(resolve => {
    deliver = resolve;
  });
  const fetch = vi.fn((cursor: string | null) =>
    cursor ? pending : Promise.resolve(first),
  );
  const options = {
    queryKey,
    staleTime: Infinity,
    initialPageParam: null as string | null,
    getNextPageParam: nextCursor,
    queryFn: ({ pageParam }: { pageParam: string | null }) => fetch(pageParam),
  };
  const observer = new InfiniteQueryObserver(client, options);
  await observer.refetch();
  const stop = observer.subscribe(() => {});
  const append = observer.fetchNextPage();
  patchPosts(client, 'alice', 'C', { hotScore: 102 });
  deliver({
    items: [post('B', 72), post('E', 70), post('F', 65)],
    nextCursor: '65-F',
  });
  await append;
  const pages = observer.getCurrentResult().data!.pages;
  expect(visiblePosts(pages).map(p => p.id)).toEqual(['A', 'B', 'C', 'E', 'F']);
  expect(pages[0].items[2].hotScore).toBe(102);
  expect(fetch.mock.calls).toEqual([[null], ['80-C']]);
  await observer.fetchNextPage();
  expect(observer.getCurrentResult().hasNextPage).toBe(false);
  expect(visiblePosts(observer.getCurrentResult().data!.pages)).toHaveLength(5);
  patchPosts(client, 'alice', 'B', null);
  expect(visiblePosts(observer.getCurrentResult().data!.pages)).toHaveLength(4);
  fetch.mockResolvedValueOnce({ items: [post('D', 95)], nextCursor: null });
  const fresh = await client.fetchInfiniteQuery({
    ...options,
    staleTime: 0,
    pages: 1,
  });
  expect(fresh.pages).toHaveLength(1);
  expect(fetch.mock.calls).toEqual([[null], ['80-C'], ['65-F'], [null]]);
  stop();
  client.clear();
});

it('isolates pending writes by actor and post', () => {
  const end = beginPostWrite('a', '1');
  expect(() => beginPostWrite('a', '1')).toThrow();
  beginPostWrite('b', '1')();
  beginPostWrite('a', '2')();
  end();
  beginPostWrite('a', '1')();
});
