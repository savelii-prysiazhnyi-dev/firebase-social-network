import {
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import type { QueryFunctionContext } from '@tanstack/react-query';
import type { PaginatedPostsResponse } from './types';
import type { User } from 'firebase/auth';
import { useAuth } from '../auth/hooks';
import {
  createPost,
  deletePost,
  getPost,
  listMyPosts,
  listPosts,
  listUserPosts,
  updatePost,
} from './api';
import type { CreatePostInput, SearchSort, UpdatePostInput } from './types';

import { viewerPostsKey, patchPosts, nextCursor } from './cache';
export { viewerPostsKey, POSTS_QUERY_KEY } from './cache';
const retainedList = {
  staleTime: Infinity,
  refetchOnWindowFocus: false,
  refetchOnReconnect: false,
};

function usePostViewer() {
  const { firebaseUser, isAuthLoading } = useAuth();
  return {
    key: viewerPostsKey(firebaseUser?.uid ?? null),
    enabled: !isAuthLoading,
    user: firebaseUser,
  };
}

// Bind the request to the same viewer as the cache key, even if auth changes
// while Axios is preparing the request.
async function viewerRequest(user: User | null, signal: AbortSignal) {
  return {
    signal,
    headers: {
      Authorization: user ? `Bearer ${await user.getIdToken()}` : false,
    },
  };
}

function usePostList(options: {
  queryKey: readonly unknown[];
  enabled: boolean;
  queryFn: (
    ctx: QueryFunctionContext<readonly unknown[], string | null>,
  ) => Promise<PaginatedPostsResponse>;
  initialPageParam: string | null;
  getNextPageParam: typeof nextCursor;
}) {
  const client = useQueryClient();
  const result = useInfiniteQuery({ ...retainedList, ...options });
  async function refresh() {
    if (
      !options.enabled ||
      client.isFetching({ queryKey: options.queryKey, exact: true })
    )
      return false;
    try {
      await client.fetchInfiniteQuery({ ...options, pages: 1, staleTime: 0 });
      return true;
    } catch {
      // The query retains its previous pages and exposes the error to PostList.
      return false;
    }
  }
  return { ...result, refresh };
}
export function useFeedPosts(sort: SearchSort, query = '', limit = 20) {
  const { key, enabled, user } = usePostViewer();
  const normalizedQuery = query.trim();
  const feedSort = sort === 'relevant' ? 'hot' : sort;
  const order = normalizedQuery ? sort : feedSort;
  return usePostList({
    queryKey: [...key, 'feed', order, normalizedQuery, limit],
    enabled,
    queryFn: async ({ pageParam, signal }) =>
      listPosts(
        {
          ...(normalizedQuery ? { searchSort: order } : { sort: feedSort }),
          limit,
          cursor: pageParam ?? undefined,
          q: normalizedQuery || undefined,
        },
        await viewerRequest(user, signal),
      ),
    initialPageParam: null as string | null,
    getNextPageParam: nextCursor,
  });
}

export function useMyPosts(uid: string | undefined, limit = 20) {
  const { key, enabled, user } = usePostViewer();
  return usePostList({
    queryKey: [...key, 'me', uid, limit],
    queryFn: async ({ pageParam, signal }) =>
      listMyPosts(
        { limit, cursor: pageParam ?? undefined },
        await viewerRequest(user, signal),
      ),
    initialPageParam: null as string | null,
    getNextPageParam: nextCursor,
    enabled: enabled && Boolean(uid) && key[1] === uid,
  });
}

export function useUserPosts(uid: string | undefined, limit = 20) {
  const { key, enabled, user } = usePostViewer();
  return usePostList({
    queryKey: [...key, 'user', uid, limit],
    queryFn: async ({ pageParam, signal }) =>
      listUserPosts(
        uid!,
        { limit, cursor: pageParam ?? undefined },
        await viewerRequest(user, signal),
      ),
    initialPageParam: null as string | null,
    getNextPageParam: nextCursor,
    enabled: enabled && Boolean(uid),
  });
}

export function usePost(postId: string | undefined) {
  const { key, enabled, user } = usePostViewer();
  return useQuery({
    queryKey: [...key, 'detail', postId],
    queryFn: async ({ signal }) =>
      getPost(postId!, await viewerRequest(user, signal)),
    enabled: enabled && Boolean(postId),
  });
}

export function useCreatePost() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      input,
      viewerUid,
    }: {
      input: CreatePostInput;
      viewerUid: string;
    }) => createPost(input, viewerUid),
    onSuccess: (created, { viewerUid }) => {
      queryClient.setQueryData(
        [...viewerPostsKey(viewerUid), 'detail', created.id],
        created,
      );
    },
  });
}

export function useUpdatePost() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      postId,
      input,
      viewerUid,
    }: {
      postId: string;
      input: UpdatePostInput;
      viewerUid: string;
    }) => updatePost(postId, input, viewerUid),
    onSuccess: (updated, { viewerUid }) => {
      patchPosts(queryClient, viewerUid, updated.id, {
        title: updated.title,
        text: updated.text,
        photoURL: updated.photoURL,
        photoStoragePath: updated.photoStoragePath,
        updatedAt: updated.updatedAt,
      });
    },
  });
}

export function useDeletePost() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      postId,
      viewerUid,
    }: {
      postId: string;
      viewerUid: string;
    }) => deletePost(postId, viewerUid),
    onSuccess: (_data, { postId, viewerUid }) =>
      patchPosts(queryClient, viewerUid, postId, null),
  });
}
