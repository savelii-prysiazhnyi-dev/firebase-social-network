import {
  type InfiniteData,
  useMutation,
  useQueryClient,
} from '@tanstack/react-query';
import { useAuth } from '../auth/hooks';
import { POSTS_QUERY_KEY, viewerPostsKey } from '../posts/hooks';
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

const REACTIONS_MUTATION_KEY = ['reactions'] as const;

interface ToggleReactionVars {
  post: Post;
  clicked: PostReactionType;
}

interface RollbackContext {
  viewerKey: ReturnType<typeof viewerPostsKey>;
  postId: string;
  previousState: Pick<
    Post,
    'myReaction' | 'likesCount' | 'dislikesCount' | 'hotScore'
  >;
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
  const { firebaseUser } = useAuth();
  const viewerKey = viewerPostsKey(firebaseUser?.uid ?? null);

  return useMutation({
    mutationKey: REACTIONS_MUTATION_KEY,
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
      await queryClient.cancelQueries({ queryKey: viewerKey });

      const previousState: RollbackContext['previousState'] = {
        myReaction: post.myReaction,
        likesCount: post.likesCount,
        dislikesCount: post.dislikesCount,
        hotScore: post.hotScore,
      };

      const nextReaction = resolveNextReaction(post.myReaction, clicked);
      queryClient.setQueriesData({ queryKey: viewerKey }, data =>
        updateCachedPosts(data, post.id, item =>
          applyOptimisticReaction(item, nextReaction),
        ),
      );

      return { viewerKey, postId: post.id, previousState };
    },
    onError: (_err, _vars, context) => {
      if (!context) return;
      queryClient.setQueriesData({ queryKey: context.viewerKey }, data =>
        updateCachedPosts(data, context.postId, item => ({
          ...item,
          ...context.previousState,
        })),
      );
    },
    onSuccess: (result, _vars, context) => {
      if (!context) return;
      if (
        result.likesCount !== undefined &&
        result.dislikesCount !== undefined &&
        result.hotScore !== undefined
      ) {
        const { likesCount, dislikesCount, hotScore, nextReaction } = result;
        queryClient.setQueriesData({ queryKey: context.viewerKey }, data =>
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
      if (
        queryClient.isMutating({ mutationKey: REACTIONS_MUTATION_KEY }) <= 1
      ) {
        void queryClient.invalidateQueries({ queryKey: POSTS_QUERY_KEY });
      }
    },
  });
}
