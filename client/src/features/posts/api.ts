import { apiClient } from '../../lib/api';
import type {
  CreatePostInput,
  FeedSort,
  PaginatedPostsResponse,
  Post,
  UpdatePostInput,
} from './types';

export async function listPosts(params: {
  sort?: FeedSort;
  limit?: number;
  cursor?: string;
  q?: string;
}): Promise<PaginatedPostsResponse> {
  const { data } = await apiClient.get<PaginatedPostsResponse>('/posts', {
    params,
  });
  return data;
}

export async function listMyPosts(params: {
  limit?: number;
  cursor?: string;
}): Promise<PaginatedPostsResponse> {
  const { data } = await apiClient.get<PaginatedPostsResponse>('/posts/me', {
    params,
  });
  return data;
}

export async function listUserPosts(
  uid: string,
  params: { limit?: number; cursor?: string },
): Promise<PaginatedPostsResponse> {
  const { data } = await apiClient.get<PaginatedPostsResponse>(
    `/users/${encodeURIComponent(uid)}/posts`,
    { params },
  );
  return data;
}

export async function getPost(postId: string): Promise<Post> {
  const { data } = await apiClient.get<Post>(
    `/posts/${encodeURIComponent(postId)}`,
  );
  return data;
}

export async function createPost(input: CreatePostInput): Promise<Post> {
  const { data } = await apiClient.post<Post>('/posts', input);
  return data;
}

export async function updatePost(
  postId: string,
  input: UpdatePostInput,
): Promise<Post> {
  const { data } = await apiClient.patch<Post>(
    `/posts/${encodeURIComponent(postId)}`,
    input,
  );
  return data;
}

export async function deletePost(postId: string): Promise<void> {
  await apiClient.delete(`/posts/${encodeURIComponent(postId)}`);
}
