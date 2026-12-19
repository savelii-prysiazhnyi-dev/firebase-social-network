import {
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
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

export function useFeedPosts(sort: FeedSort, query = '', limit = 20) {
  const normalizedQuery = query.trim();
  return useInfiniteQuery({
    queryKey: ['posts', 'feed', sort, normalizedQuery, limit],
    queryFn: ({ pageParam }) =>
      listPosts({
        sort,
        limit,
        cursor: pageParam ?? undefined,
        q: normalizedQuery || undefined,
      }),
    initialPageParam: null as string | null,
    getNextPageParam: lastPage => lastPage.nextCursor,
  });
}

export function useMyPosts(uid: string | undefined, limit = 20) {
  return useInfiniteQuery({
    queryKey: ['posts', 'me', uid ?? 'anon', limit],
    queryFn: ({ pageParam }) =>
      listMyPosts({ limit, cursor: pageParam ?? undefined }),
    initialPageParam: null as string | null,
    getNextPageParam: lastPage => lastPage.nextCursor,
    enabled: Boolean(uid),
  });
}

export function useUserPosts(uid: string | undefined, limit = 20) {
  return useInfiniteQuery({
    queryKey: ['posts', 'user', uid, limit],
    queryFn: ({ pageParam }) =>
      listUserPosts(uid!, { limit, cursor: pageParam ?? undefined }),
    initialPageParam: null as string | null,
    getNextPageParam: lastPage => lastPage.nextCursor,
    enabled: Boolean(uid),
  });
}

export function usePost(postId: string | undefined) {
  return useQuery({
    queryKey: ['posts', 'detail', postId],
    queryFn: () => getPost(postId!),
    enabled: Boolean(postId),
  });
}

export function useCreatePost() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: CreatePostInput) => createPost(input),
    onSuccess: created => {
      queryClient.setQueryData(['posts', 'detail', created.id], created);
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
    }: {
      postId: string;
      input: UpdatePostInput;
    }) => updatePost(postId, input),
    onSuccess: updated => {
      queryClient.setQueryData(['posts', 'detail', updated.id], updated);
      void queryClient.invalidateQueries({ queryKey: POSTS_QUERY_KEY });
    },
  });
}

export function useDeletePost() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (postId: string) => deletePost(postId),
    onSuccess: (_data, postId) => {
      queryClient.removeQueries({ queryKey: ['posts', 'detail', postId] });
      void queryClient.invalidateQueries({ queryKey: POSTS_QUERY_KEY });
    },
  });
}
