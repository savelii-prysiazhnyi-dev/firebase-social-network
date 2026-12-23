import { z } from 'zod';

export const notificationTypeSchema = z.enum([
  'like',
  'dislike',
  'comment',
  'reply',
]);

export type NotificationType = z.infer<typeof notificationTypeSchema>;

export const listNotificationsQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(50).default(20),
  cursor: z.string().trim().min(1).max(256).optional(),
});

export type ListNotificationsQuery = z.infer<
  typeof listNotificationsQuerySchema
>;

export interface NotificationActorSummary {
  uid: string;
  displayName: string;
  photoURL: string | null;
}

export interface NotificationResponse {
  id: string;
  type: NotificationType;
  actor: NotificationActorSummary;
  postId: string;
  postTitle: string;
  commentId: string | null;
  commentPreview: string | null;
  read: boolean;
  createdAt: string;
}

export interface PaginatedNotificationsResponse {
  items: NotificationResponse[];
  nextCursor: string | null;
}
