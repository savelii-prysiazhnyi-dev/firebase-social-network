import type { AxiosRequestConfig } from 'axios';
import { apiClient, mutationAuthConfig } from '../../lib/api';
import type {
  CreatePostInput,
  FeedSort,
  SearchSort,
  PaginatedPostsResponse,
  Post,
  UpdatePostInput,
} from './types';

export async function listPosts(
  params: {
    sort?: FeedSort;
    searchSort?: SearchSort;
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

// During a staggered rollout the write may succeed without returning stats.
// Failure of this optional read must never turn that write into a failed mutation.
export async function readLegacyPostStats(postId: string, viewerUid: string) {
  try {
    return await getPost(postId, await mutationAuthConfig(viewerUid));
  } catch {
    // Retain the existing card until refresh, including any optimistic reaction.
    return undefined;
  }
}

export async function createPost(
  input: CreatePostInput,
  viewerUid: string,
): Promise<Post> {
  const { data } = await apiClient.post<Post>(
    '/posts',
    input,
    await mutationAuthConfig(viewerUid),
  );
  return data;
}

export async function updatePost(
  postId: string,
  input: UpdatePostInput,
  viewerUid: string,
): Promise<Post> {
  const { data } = await apiClient.patch<Post>(
    `/posts/${encodeURIComponent(postId)}`,
    input,
    await mutationAuthConfig(viewerUid),
  );
  return data;
}

export async function deletePost(
  postId: string,
  viewerUid: string,
): Promise<void> {
  await apiClient.delete(
    `/posts/${encodeURIComponent(postId)}`,
    await mutationAuthConfig(viewerUid),
  );
}
