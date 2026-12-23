import { apiClient } from '../../lib/api';
import type { PaginatedNotifications } from './types';

export async function fetchNotifications(params: {
  limit?: number;
  cursor?: string;
}): Promise<PaginatedNotifications> {
  const { data } = await apiClient.get<PaginatedNotifications>(
    '/notifications',
    { params },
  );
  return data;
}

export async function markNotificationsRead(): Promise<{
  unreadCount: number;
}> {
  const { data } = await apiClient.post<{ unreadCount: number }>(
    '/notifications/read',
  );
  return data;
}

export async function markNotificationRead(
  notificationId: string,
): Promise<{ id: string; read: true }> {
  const { data } = await apiClient.post<{ id: string; read: true }>(
    `/notifications/${notificationId}/read`,
  );
  return data;
}
