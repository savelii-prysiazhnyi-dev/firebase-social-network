export type NotificationType = 'like' | 'dislike' | 'comment' | 'reply';

export interface NotificationActor {
  uid: string;
  displayName: string;
  photoURL: string | null;
}

export interface NotificationItem {
  id: string;
  type: NotificationType;
  actor: NotificationActor;
  postId: string;
  postTitle: string;
  commentId: string | null;
  commentPreview: string | null;
  read: boolean;
  createdAt: string;
}

export interface PaginatedNotifications {
  items: NotificationItem[];
  nextCursor: string | null;
}
