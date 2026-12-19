import { z } from 'zod';
import type { PostReactionType } from '../../posts/dto/post.schemas.js';

export const setReactionSchema = z
  .object({
    type: z.enum(['like', 'dislike']),
  })
  .strict();

export type SetReactionInput = z.infer<typeof setReactionSchema>;

export interface ReactionMutationResponse {
  postId: string;
  myReaction: PostReactionType | null;
  likesCount: number;
  dislikesCount: number;
  hotScore: number;
}
