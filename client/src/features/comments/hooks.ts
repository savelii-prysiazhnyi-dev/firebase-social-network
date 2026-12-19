import {
  useInfiniteQuery,
  useMutation,
  useQueryClient,
} from '@tanstack/react-query';
import { POSTS_QUERY_KEY } from '../posts/hooks';
import {
  createComment,
  deleteComment,
  listComments,
  updateComment,
} from './api';
import type { CreateCommentInput, UpdateCommentInput } from './types';

export function commentsQueryKey(postId: string) {
  return ['comments', postId] as const;
}

export function usePostComments(postId: string, limit = 20) {
  return useInfiniteQuery({
    queryKey: ['comments', postId, 'top', limit],
    queryFn: ({ pageParam }) =>
      listComments(postId, { limit, cursor: pageParam ?? undefined }),
    initialPageParam: null as string | null,
    getNextPageParam: lastPage => lastPage.nextCursor,
    enabled: Boolean(postId),
  });
}

export function useCommentReplies(
  postId: string,
  parentCommentId: string,
  enabled: boolean,
  limit = 20,
) {
  return useInfiniteQuery({
    queryKey: ['comments', postId, 'replies', parentCommentId, limit],
    queryFn: ({ pageParam }) =>
      listComments(postId, {
        parentCommentId,
        limit,
        cursor: pageParam ?? undefined,
      }),
    initialPageParam: null as string | null,
    getNextPageParam: lastPage => lastPage.nextCursor,
    enabled: Boolean(postId && parentCommentId && enabled),
  });
}

export function useCreateComment(postId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: CreateCommentInput) => createComment(postId, input),
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: commentsQueryKey(postId),
      });
      void queryClient.invalidateQueries({ queryKey: POSTS_QUERY_KEY });
    },
  });
}

export function useUpdateComment(postId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      commentId,
      input,
    }: {
      commentId: string;
      input: UpdateCommentInput;
    }) => updateComment(postId, commentId, input),
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: commentsQueryKey(postId),
      });
    },
  });
}

export function useDeleteComment(postId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (commentId: string) => deleteComment(postId, commentId),
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: commentsQueryKey(postId),
      });
      void queryClient.invalidateQueries({ queryKey: POSTS_QUERY_KEY });
    },
  });
}
