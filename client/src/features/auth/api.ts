import { apiClient } from '../../lib/api';
import type { SyncUserInput, UserProfile } from './types';

export async function syncUserProfile(
  input: SyncUserInput = {},
): Promise<UserProfile> {
  const { data } = await apiClient.post<UserProfile>('/users/sync', input);
  return data;
}

export async function getMyProfile(): Promise<UserProfile> {
  const { data } = await apiClient.get<UserProfile>('/users/me');
  return data;
}

export async function deleteMyAccount(): Promise<void> {
  await apiClient.delete('/users/me');
}
