import { useNavigate } from 'react-router-dom';
import { Avatar } from '../../../components/ui/Avatar';
import { Button } from '../../../components/ui/Button';
import { Icon, type IconName } from '../../../components/ui/Icon';
import { useAuth } from '../../auth/hooks';
import { formatRelativeTime } from '../../posts/lib/format-relative-time';
import {
  useMarkAllNotificationsRead,
  useMarkNotificationRead,
  useNotifications,
} from '../hooks';
import { formatNotificationAction } from '../lib/realtime-helpers';
import type { NotificationItem, NotificationType } from '../types';

function dedupeById(items: NotificationItem[]): NotificationItem[] {
  const seen = new Set<string>();
  return items.filter(item => {
    if (seen.has(item.id)) return false;
    seen.add(item.id);
    return true;
  });
}

function getNotificationBadge(type: NotificationType): {
  icon: IconName;
  colorClass: string;
} {
  switch (type) {
    case 'like':
      return {
        icon: 'thumbsUp',
        colorClass: 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400',
      };
    case 'dislike':
      return {
        icon: 'thumbsDown',
        colorClass: 'bg-rose-500/15 text-rose-600 dark:text-rose-400',
      };
    case 'comment':
    case 'reply':
      return {
        icon: 'message',
        colorClass: 'bg-accent-primary/15 text-accent-primary',
      };
  }
}

export function NotificationsPage() {
  const navigate = useNavigate();
  const { firebaseUser } = useAuth();
  const uid = firebaseUser?.uid;
  const notificationsQuery = useNotifications(uid);
  const markAllRead = useMarkAllNotificationsRead(uid);
  const markOneRead = useMarkNotificationRead(uid);

  const items = dedupeById(
    notificationsQuery.data?.pages.flatMap(page => page.items) ?? [],
  );
  const hasUnread = items.some(item => !item.read);

  const handleOpenNotification = (item: NotificationItem) => {
    if (!item.read) {
      markOneRead.mutate(item.id);
    }
    void navigate(`/posts/${item.postId}`);
  };

  return (
    <div>
      <div className="mb-4 flex items-center justify-between gap-3">
        <h1 className="text-lg font-semibold">Notifications</h1>
        {hasUnread && (
          <Button
            size="sm"
            variant="secondary"
            icon={<Icon name="check" size={14} />}
            loading={markAllRead.isPending}
            onClick={() => markAllRead.mutate()}
          >
            Mark all as read
          </Button>
        )}
      </div>

      {notificationsQuery.isPending ? (
        <div
          className="space-y-2"
          aria-busy="true"
          aria-label="Loading notifications"
        >
          {Array.from({ length: 4 }).map((_, idx) => (
            <div
              key={idx}
              className="flex items-start gap-3 rounded-xl border border-border-subtle bg-bg-surface p-3.5"
            >
              <div className="h-9 w-9 shrink-0 animate-pulse rounded-full bg-bg-hover" />
              <div className="min-w-0 flex-1 space-y-2">
                <div className="h-3.5 w-3/4 animate-pulse rounded bg-bg-hover" />
                <div className="h-3 w-1/3 animate-pulse rounded bg-bg-hover" />
              </div>
            </div>
          ))}
        </div>
      ) : notificationsQuery.isError ? (
        <div className="rounded-xl border border-border-subtle bg-bg-surface p-6 text-center">
          <p className="text-sm font-medium text-text-primary">
            Could not load notifications
          </p>
          <p className="mt-1 text-xs text-text-muted">
            Please check your connection and try again.
          </p>
          <Button
            size="sm"
            variant="secondary"
            className="mt-4"
            onClick={() => void notificationsQuery.refetch()}
          >
            Retry
          </Button>
        </div>
      ) : items.length === 0 ? (
        <div className="rounded-xl border border-border-subtle bg-bg-surface p-8 text-center">
          <div className="mx-auto mb-3 flex h-10 w-10 items-center justify-center rounded-full bg-bg-hover text-text-muted">
            <Icon name="bell" size={18} />
          </div>
          <p className="text-sm font-medium text-text-primary">
            No notifications yet
          </p>
          <p className="mt-1 text-xs text-text-muted">
            When someone likes, dislikes, or comments on your posts, you&apos;ll
            see it here.
          </p>
        </div>
      ) : (
        <section aria-label="Notification list" className="space-y-2">
          {items.map(item => {
            const badge = getNotificationBadge(item.type);
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleOpenNotification(item)}
                className={`group flex w-full items-start gap-3 rounded-xl border p-3.5 text-left transition-colors ${
                  item.read
                    ? 'border-border-subtle bg-bg-surface hover:bg-bg-hover/60'
                    : 'border-accent-primary/30 bg-accent-primary/[0.04] hover:bg-accent-primary/[0.08]'
                }`}
              >
                <div className="relative shrink-0">
                  <Avatar
                    src={item.actor.photoURL}
                    name={item.actor.displayName}
                    size="sm"
                  />
                  <span
                    aria-hidden="true"
                    className={`absolute -right-1 -bottom-1 flex h-4.5 w-4.5 items-center justify-center rounded-full border border-bg-surface ${badge.colorClass}`}
                  >
                    <Icon name={badge.icon} size={10} />
                  </span>
                </div>

                <div className="min-w-0 flex-1">
                  <p className="text-sm leading-snug text-text-primary">
                    <span className="font-semibold">
                      {item.actor.displayName}
                    </span>{' '}
                    <span className="text-text-secondary">
                      {formatNotificationAction(item.type)}
                    </span>
                    {item.postTitle ? (
                      <>
                        {' '}
                        <span className="font-medium text-text-primary">
                          &ldquo;{item.postTitle}&rdquo;
                        </span>
                      </>
                    ) : null}
                  </p>

                  {item.commentPreview ? (
                    <p className="mt-1 line-clamp-2 text-xs text-text-muted">
                      {item.commentPreview}
                    </p>
                  ) : null}

                  <p className="mt-1 text-xs text-text-muted">
                    {formatRelativeTime(item.createdAt)}
                  </p>
                </div>

                {!item.read && (
                  <span
                    aria-label="Unread"
                    className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-accent-primary"
                  />
                )}
              </button>
            );
          })}

          {notificationsQuery.hasNextPage && (
            <div className="pt-2 text-center">
              <Button
                size="sm"
                variant="secondary"
                loading={notificationsQuery.isFetchingNextPage}
                onClick={() => void notificationsQuery.fetchNextPage()}
              >
                Load more
              </Button>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
