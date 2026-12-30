import { apiClient, mutationAuthConfig } from '../../lib/api';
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
  viewerUid: string,
): Promise<ReactionMutationResponse> {
  const { data } = await apiClient.put<ReactionMutationResponse>(
    `/posts/${encodeURIComponent(postId)}/reaction`,
    { type },
    await mutationAuthConfig(viewerUid),
  );
  return data;
}

export async function removePostReaction(
  postId: string,
  viewerUid: string,
): Promise<ReactionMutationResponse | undefined> {
  const { data } = await apiClient.delete<ReactionMutationResponse | undefined>(
    `/posts/${encodeURIComponent(postId)}/reaction`,
    await mutationAuthConfig(viewerUid),
  );
  return data;
}
