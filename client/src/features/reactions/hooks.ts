import {
  type InfiniteData,
  type QueryKey,
  useMutation,
  useQueryClient,
} from '@tanstack/react-query';
import { POSTS_QUERY_KEY } from '../posts/hooks';
import type {
  PaginatedPostsResponse,
  Post,
  PostReactionType,
} from '../posts/types';
import { removePostReaction, setPostReaction } from './api';
import {
  applyOptimisticReaction,
  resolveNextReaction,
} from './lib/optimistic-reaction';

interface ToggleReactionVars {
  post: Post;
  clicked: PostReactionType;
}

interface RollbackContext {
  previousQueries: Array<[QueryKey, unknown]>;
}

function isInfinitePostsData(
  data: unknown,
): data is InfiniteData<PaginatedPostsResponse> {
  return (
    typeof data === 'object' &&
    data !== null &&
    'pages' in data &&
    Array.isArray((data as InfiniteData<PaginatedPostsResponse>).pages)
  );
}

function isSinglePost(data: unknown): data is Post {
  return (
    typeof data === 'object' &&
    data !== null &&
    'id' in data &&
    'likesCount' in data &&
    'dislikesCount' in data
  );
}

function updateCachedPosts(
  data: unknown,
  postId: string,
  updater: (post: Post) => Post,
): unknown {
  if (isInfinitePostsData(data)) {
    return {
      ...data,
      pages: data.pages.map(page => ({
        ...page,
        items: page.items.map(item =>
          item.id === postId ? updater(item) : item,
        ),
      })),
    };
  }
  if (isSinglePost(data) && data.id === postId) {
    return updater(data);
  }
  return data;
}

export function useTogglePostReaction() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ post, clicked }: ToggleReactionVars) => {
      const next = resolveNextReaction(post.myReaction, clicked);
      if (next === null) {
        await removePostReaction(post.id);
        return {
          postId: post.id,
          nextReaction: null as PostReactionType | null,
        };
      }
      const server = await setPostReaction(post.id, next);
      return {
        postId: post.id,
        nextReaction: server.myReaction,
        likesCount: server.likesCount,
        dislikesCount: server.dislikesCount,
        hotScore: server.hotScore,
      };
    },
    onMutate: async ({ post, clicked }): Promise<RollbackContext> => {
      await queryClient.cancelQueries({ queryKey: POSTS_QUERY_KEY });
      const previousQueries = queryClient.getQueriesData({
        queryKey: POSTS_QUERY_KEY,
      });

      const nextReaction = resolveNextReaction(post.myReaction, clicked);
      queryClient.setQueriesData({ queryKey: POSTS_QUERY_KEY }, data =>
        updateCachedPosts(data, post.id, item =>
          applyOptimisticReaction(item, nextReaction),
        ),
      );

      return { previousQueries };
    },
    onError: (_err, _vars, context) => {
      if (!context) return;
      for (const [key, snapshot] of context.previousQueries) {
        queryClient.setQueryData(key, snapshot);
      }
    },
    onSuccess: result => {
      if (
        result.likesCount !== undefined &&
        result.dislikesCount !== undefined &&
        result.hotScore !== undefined
      ) {
        const { likesCount, dislikesCount, hotScore, nextReaction } = result;
        queryClient.setQueriesData({ queryKey: POSTS_QUERY_KEY }, data =>
          updateCachedPosts(data, result.postId, item => ({
            ...item,
            myReaction: nextReaction,
            likesCount,
            dislikesCount,
            hotScore,
          })),
        );
      }
    },
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: POSTS_QUERY_KEY });
    },
  });
}
