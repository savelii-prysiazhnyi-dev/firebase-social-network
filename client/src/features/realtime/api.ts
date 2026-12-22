import { apiClient } from '../../lib/api';

export async function markNotificationsRead(): Promise<{
  unreadCount: number;
}> {
  const { data } = await apiClient.post<{ unreadCount: number }>(
    '/notifications/read',
  );
  return data;
}
