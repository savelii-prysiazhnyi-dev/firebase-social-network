import type { Post, PostReactionType } from '../../posts/types';

export function resolveNextReaction(
  current: PostReactionType | null,
  clicked: PostReactionType,
): PostReactionType | null {
  return current === clicked ? null : clicked;
}

export function applyOptimisticReaction(
  post: Post,
  nextReaction: PostReactionType | null,
): Post {
  const prev = post.myReaction;
  if (prev === nextReaction) {
    return post;
  }

  const likesCount = Math.max(
    0,
    post.likesCount +
      (nextReaction === 'like' ? 1 : 0) -
      (prev === 'like' ? 1 : 0),
  );
  const dislikesCount = Math.max(
    0,
    post.dislikesCount +
      (nextReaction === 'dislike' ? 1 : 0) -
      (prev === 'dislike' ? 1 : 0),
  );

  return {
    ...post,
    myReaction: nextReaction,
    likesCount,
    dislikesCount,
  };
}
