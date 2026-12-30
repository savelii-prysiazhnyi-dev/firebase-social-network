import type { InfiniteData, QueryClient } from '@tanstack/react-query';
import type { PaginatedPostsResponse, Post } from './types';
export const POSTS_QUERY_KEY = ['posts'] as const;
export const viewerPostsKey = (uid: string | null) =>
  [...POSTS_QUERY_KEY, uid] as const;
type Pages = InfiniteData<PaginatedPostsResponse>;
type Patch = Partial<Post> | null;

function patchData(data: Pages | Post | undefined, id: string, patch: Patch) {
  if (!data) return;
  if (!('pages' in data))
    return data.id === id && patch ? { ...data, ...patch } : undefined;
  let changed = false;
  const pages = data.pages.map(page => {
    if (!page.items.some(item => item.id === id)) return page;
    changed = true;
    return {
      ...page,
      items: patch
        ? page.items.map(item =>
            item.id === id ? { ...item, ...patch } : item,
          )
        : page.items.filter(item => item.id !== id),
    };
  });
  return changed ? { ...data, pages } : undefined;
}

// Patches are absolute values. A pending infinite fetch captured the old pages
// before the write, so replay the same fields when that specific read finishes.
export function patchPosts(
  client: QueryClient,
  uid: string,
  id: string,
  patch: Patch,
) {
  const cache = client.getQueryCache();
  for (const query of cache.findAll({
    queryKey: patch ? viewerPostsKey(uid) : POSTS_QUERY_KEY,
  })) {
    if (!patch && query.queryKey[2] === 'detail' && query.queryKey[3] === id) {
      cache.remove(query);
      continue;
    }
    const apply = () => {
      if (cache.get(query.queryHash) !== query) return;
      client.setQueryData<Pages | Post>(query.queryKey, data =>
        patchData(data, id, patch),
      );
    };
    apply();
    if (query.state.fetchStatus !== 'idle' && query.promise) {
      const stop = cache.subscribe(event => {
        if (event.query !== query) return;
        if (event.type === 'removed') {
          stop();
          return;
        }
        if (event.type !== 'updated') return;
        const { action } = event;
        if (action.type === 'success' && action.manual) return;
        if (
          action.type === 'success' ||
          action.type === 'error' ||
          query.state.fetchStatus === 'idle'
        ) {
          stop();
          if (action.type === 'success') apply();
        }
      });
    }
  }
}

const busy = new Set<string>();
export function beginPostWrite(uid: string, id: string) {
  const key = JSON.stringify([uid, id]);
  if (busy.has(key)) throw new Error('Another update to this post is pending');
  busy.add(key);
  return () => {
    busy.delete(key);
  };
}

export function visiblePosts(pages: PaginatedPostsResponse[] = []) {
  const seen = new Set<string>();
  return pages
    .flatMap(page => page.items)
    .filter(item => {
      if (seen.has(item.id)) return false;
      seen.add(item.id);
      return true;
    });
}
export function nextCursor(
  page: PaginatedPostsResponse,
  _pages: PaginatedPostsResponse[],
  _last: string | null,
  params: (string | null)[],
) {
  return params.includes(page.nextCursor) ? null : page.nextCursor;
}
