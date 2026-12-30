import {
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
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
import type { CreatePostInput, FeedSort, UpdatePostInput } from './types';

export const POSTS_QUERY_KEY = ['posts'] as const;

export function viewerPostsKey(uid: string | null) {
  return [...POSTS_QUERY_KEY, uid] as const;
}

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

export function useFeedPosts(sort: FeedSort, query = '', limit = 20) {
  const { key, enabled, user } = usePostViewer();
  const normalizedQuery = query.trim();
  return useInfiniteQuery({
    queryKey: [...key, 'feed', sort, normalizedQuery, limit],
    enabled,
    queryFn: async ({ pageParam, signal }) =>
      listPosts(
        {
          sort,
          limit,
          cursor: pageParam ?? undefined,
          q: normalizedQuery || undefined,
        },
        await viewerRequest(user, signal),
      ),
    initialPageParam: null as string | null,
    getNextPageParam: lastPage => lastPage.nextCursor,
  });
}

export function useMyPosts(uid: string | undefined, limit = 20) {
  const { key, enabled, user } = usePostViewer();
  return useInfiniteQuery({
    queryKey: [...key, 'me', uid, limit],
    queryFn: async ({ pageParam, signal }) =>
      listMyPosts(
        { limit, cursor: pageParam ?? undefined },
        await viewerRequest(user, signal),
      ),
    initialPageParam: null as string | null,
    getNextPageParam: lastPage => lastPage.nextCursor,
    enabled: enabled && Boolean(uid) && key[1] === uid,
  });
}

export function useUserPosts(uid: string | undefined, limit = 20) {
  const { key, enabled, user } = usePostViewer();
  return useInfiniteQuery({
    queryKey: [...key, 'user', uid, limit],
    queryFn: async ({ pageParam, signal }) =>
      listUserPosts(
        uid!,
        { limit, cursor: pageParam ?? undefined },
        await viewerRequest(user, signal),
      ),
    initialPageParam: null as string | null,
    getNextPageParam: lastPage => lastPage.nextCursor,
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
      void queryClient.invalidateQueries({ queryKey: POSTS_QUERY_KEY });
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
      queryClient.setQueryData(
        [...viewerPostsKey(viewerUid), 'detail', updated.id],
        updated,
      );
      void queryClient.invalidateQueries({ queryKey: POSTS_QUERY_KEY });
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
    onSuccess: (_data, { postId }) => {
      queryClient.removeQueries({
        queryKey: POSTS_QUERY_KEY,
        predicate: ({ queryKey }) =>
          queryKey[2] === 'detail' && queryKey[3] === postId,
      });
      void queryClient.invalidateQueries({ queryKey: POSTS_QUERY_KEY });
    },
  });
}
