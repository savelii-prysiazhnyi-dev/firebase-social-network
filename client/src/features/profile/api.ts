import { ApiError, apiClient } from '../../lib/api';
import type { UserProfile } from '../auth/types';
import type { PublicUserProfile, UpdateProfileInput } from './types';

export async function updateMyProfile(
  input: UpdateProfileInput,
): Promise<UserProfile> {
  const { data } = await apiClient.patch<UserProfile>('/users/me', input);
  return data;
}

export async function getPublicProfile(
  uid: string,
): Promise<PublicUserProfile> {
  const trimmed = uid.trim();
  if (!trimmed || trimmed === 'me') {
    throw new ApiError({
      statusCode: 404,
      error: 'Not Found',
      message: 'User not found',
    });
  }
  const { data } = await apiClient.get<PublicUserProfile>(
    `/users/${encodeURIComponent(trimmed)}`,
  );
  return data;
}
