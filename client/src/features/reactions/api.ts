import { apiClient } from '../../lib/api';
import type { PostReactionType } from '../posts/types';

export interface ReactionMutationResponse {
  postId: string;
  myReaction: PostReactionType | null;
  likesCount: number;
  dislikesCount: number;
  hotScore: number;
}

export async function setPostReaction(
  postId: string,
  type: PostReactionType,
): Promise<ReactionMutationResponse> {
  const { data } = await apiClient.put<ReactionMutationResponse>(
    `/posts/${encodeURIComponent(postId)}/reaction`,
    { type },
  );
  return data;
}

export async function removePostReaction(postId: string): Promise<void> {
  await apiClient.delete(`/posts/${encodeURIComponent(postId)}/reaction`);
}
