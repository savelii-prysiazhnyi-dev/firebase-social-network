import { apiClient } from '../../lib/api';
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
  const { data } = await apiClient.get<PublicUserProfile>(`/users/${uid}`);
  return data;
}
