import type { AxiosRequestConfig } from 'axios';
import { apiClient } from '../../lib/api';
import type {
  CreatePostInput,
  FeedSort,
  PaginatedPostsResponse,
  Post,
  UpdatePostInput,
} from './types';

export async function listPosts(
  params: {
    sort?: FeedSort;
    limit?: number;
    cursor?: string;
    q?: string;
  },
  config?: AxiosRequestConfig,
): Promise<PaginatedPostsResponse> {
  const { data } = await apiClient.get<PaginatedPostsResponse>('/posts', {
    ...config,
    params,
  });
  return data;
}

export async function listMyPosts(
  params: {
    limit?: number;
    cursor?: string;
  },
  config?: AxiosRequestConfig,
): Promise<PaginatedPostsResponse> {
  const { data } = await apiClient.get<PaginatedPostsResponse>('/posts/me', {
    ...config,
    params,
  });
  return data;
}

export async function listUserPosts(
  uid: string,
  params: { limit?: number; cursor?: string },
  config?: AxiosRequestConfig,
): Promise<PaginatedPostsResponse> {
  const { data } = await apiClient.get<PaginatedPostsResponse>(
    `/users/${encodeURIComponent(uid)}/posts`,
    { ...config, params },
  );
  return data;
}

export async function getPost(
  postId: string,
  config?: AxiosRequestConfig,
): Promise<Post> {
  const { data } = await apiClient.get<Post>(
    `/posts/${encodeURIComponent(postId)}`,
    config,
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
