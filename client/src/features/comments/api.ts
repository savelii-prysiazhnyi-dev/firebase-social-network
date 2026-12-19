import { apiClient } from '../../lib/api';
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

export async function createComment(
  postId: string,
  input: CreateCommentInput,
): Promise<Comment> {
  const { data } = await apiClient.post<Comment>(
    `/posts/${encodeURIComponent(postId)}/comments`,
    input,
  );
  return data;
}

export async function updateComment(
  postId: string,
  commentId: string,
  input: UpdateCommentInput,
): Promise<Comment> {
  const { data } = await apiClient.patch<Comment>(
    `/posts/${encodeURIComponent(postId)}/comments/${encodeURIComponent(commentId)}`,
    input,
  );
  return data;
}

export async function deleteComment(
  postId: string,
  commentId: string,
): Promise<void> {
  await apiClient.delete(
    `/posts/${encodeURIComponent(postId)}/comments/${encodeURIComponent(commentId)}`,
  );
}
