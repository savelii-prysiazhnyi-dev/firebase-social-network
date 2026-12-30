import { apiClient, mutationAuthConfig } from '../../lib/api';
import type {
  Comment,
  CreateCommentInput,
  PaginatedCommentsResponse,
  UpdateCommentInput,
} from './types';

export async function listComments(
  postId: string,
  params: { parentCommentId?: string; limit?: number; cursor?: string } = {},
): Promise<PaginatedCommentsResponse> {
  const { data } = await apiClient.get<PaginatedCommentsResponse>(
    `/posts/${encodeURIComponent(postId)}/comments`,
    { params },
  );
  return data;
}

type Stats = { commentsCount: number; hotScore: number };
export async function createComment(
  postId: string,
  input: CreateCommentInput,
  viewerUid: string,
): Promise<Comment & { postStats?: Stats }> {
  const { data } = await apiClient.post<Comment & { postStats?: Stats }>(
    `/posts/${encodeURIComponent(postId)}/comments`,
    input,
    await mutationAuthConfig(viewerUid),
  );
  return data;
}

export async function updateComment(
  postId: string,
  commentId: string,
  input: UpdateCommentInput,
  viewerUid: string,
): Promise<Comment> {
  const { data } = await apiClient.patch<Comment>(
    `/posts/${encodeURIComponent(postId)}/comments/${encodeURIComponent(commentId)}`,
    input,
    await mutationAuthConfig(viewerUid),
  );
  return data;
}

export async function deleteComment(
  postId: string,
  commentId: string,
  viewerUid: string,
): Promise<Stats | undefined> {
  const { data } = await apiClient.delete<Stats | undefined>(
    `/posts/${encodeURIComponent(postId)}/comments/${encodeURIComponent(commentId)}`,
    await mutationAuthConfig(viewerUid),
  );
  return data;
}
