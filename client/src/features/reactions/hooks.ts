import { useMutation, useQueryClient } from '@tanstack/react-query';
import { mutationAuthConfig } from '../../lib/api';
import { getPost } from '../posts/api';
import { beginPostWrite, patchPosts } from '../posts/cache';
import type { Post, PostReactionType } from '../posts/types';
import { removePostReaction, setPostReaction } from './api';
import {
  applyOptimisticReaction,
  resolveNextReaction,
} from './lib/optimistic-reaction';

interface ToggleReactionVars {
  post: Post;
  clicked: PostReactionType;
  viewerUid: string;
}

function reactionFields({
  likesCount,
  dislikesCount,
  myReaction,
  hotScore,
}: Pick<Post, 'likesCount' | 'dislikesCount' | 'myReaction' | 'hotScore'>) {
  return { likesCount, dislikesCount, myReaction, hotScore };
}

export function useTogglePostReaction() {
  const client = useQueryClient();
  return useMutation({
    mutationKey: ['reactions'],
    mutationFn: async ({ post, clicked, viewerUid }: ToggleReactionVars) => {
      const next = resolveNextReaction(post.myReaction, clicked);
      if (next) return setPostReaction(post.id, next, viewerUid);
      const result = await removePostReaction(post.id, viewerUid);
      // Older deployments return an empty 204.
      return result || getPost(post.id, await mutationAuthConfig(viewerUid));
    },
    onMutate: ({ post, clicked, viewerUid }) => {
      const release = beginPostWrite(viewerUid, post.id);
      const optimistic = applyOptimisticReaction(
        post,
        resolveNextReaction(post.myReaction, clicked),
      );
      patchPosts(client, viewerUid, post.id, reactionFields(optimistic));
      return { release };
    },
    onError: (_error, { post, viewerUid }, context) => {
      if (context) patchPosts(client, viewerUid, post.id, reactionFields(post));
    },
    onSuccess: (result, { post, viewerUid }) =>
      patchPosts(client, viewerUid, post.id, reactionFields(result)),
    onSettled: (_data, _error, _vars, context) => context?.release(),
  });
}
