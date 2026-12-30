import {
  useInfiniteQuery,
  useMutation,
  useQueryClient,
} from '@tanstack/react-query';
import { beginPostWrite, patchPosts } from '../posts/cache';
import { mutationAuthConfig } from '../../lib/api';
import { getPost } from '../posts/api';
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

function useCommentWrite<T>(
  postId: string,
  write: (
    input: T,
    uid: string,
  ) => Promise<{ commentsCount: number; hotScore: number } | undefined>,
) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async ({
      input,
      viewerUid,
    }: {
      input: T;
      viewerUid: string;
    }) => {
      const release = beginPostWrite(viewerUid, postId);
      try {
        const result = await write(input, viewerUid);
        void client.invalidateQueries({ queryKey: commentsQueryKey(postId) });
        const { commentsCount, hotScore } =
          result ||
          (await getPost(postId, await mutationAuthConfig(viewerUid)));
        patchPosts(client, viewerUid, postId, { commentsCount, hotScore });
      } finally {
        release();
      }
    },
  });
}

export function useCreateComment(postId: string) {
  return useCommentWrite<CreateCommentInput>(
    postId,
    async (input, uid) => (await createComment(postId, input, uid)).postStats,
  );
}

export function useDeleteComment(postId: string) {
  return useCommentWrite<string>(postId, (id, uid) =>
    deleteComment(postId, id, uid),
  );
}
export function useUpdateComment(postId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      commentId,
      viewerUid,
      input,
    }: {
      commentId: string;
      viewerUid: string;
      input: UpdateCommentInput;
    }) => updateComment(postId, commentId, input, viewerUid),
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: commentsQueryKey(postId),
      });
    },
  });
}
