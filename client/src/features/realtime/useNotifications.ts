import {
  type InfiniteData,
  useInfiniteQuery,
  useMutation,
  useQueryClient,
} from '@tanstack/react-query';
import { onValue, ref } from 'firebase/database';
import { useCallback, useEffect, useRef, useState } from 'react';
import { rtdb } from '../../lib/firebase';
import {
  fetchNotifications,
  markNotificationRead,
  markNotificationsRead,
} from './api';
import type { PaginatedNotifications } from './types';

export const notificationKeys = {
  all: ['notifications'] as const,
  list: (uid: string | undefined) =>
    [...notificationKeys.all, 'list', uid ?? 'anon'] as const,
};

export function useUnreadNotifications(uid: string | null): {
  unreadCount: number;
  isMarkingRead: boolean;
  markAsRead: () => Promise<void>;
} {
  const queryClient = useQueryClient();
  const [unreadCount, setUnreadCount] = useState(0);
  const [isMarkingRead, setIsMarkingRead] = useState(false);
  const prevCountRef = useRef<number | null>(null);

  useEffect(() => {
    prevCountRef.current = null;
    if (!rtdb || !uid) {
      setUnreadCount(0);
      return;
    }

    const countRef = ref(rtdb, `notifications/${uid}/unreadCount`);
    const unsubscribe = onValue(
      countRef,
      snapshot => {
        const val: unknown = snapshot.val();
        const nextCount =
          typeof val === 'number' && Number.isFinite(val)
            ? Math.max(0, Math.floor(val))
            : 0;
        const prev = prevCountRef.current;
        prevCountRef.current = nextCount;
        setUnreadCount(nextCount);
        if (prev !== null && nextCount > prev) {
          void queryClient.invalidateQueries({
            queryKey: notificationKeys.list(uid),
          });
        }
      },
      () => {
        setUnreadCount(0);
      },
    );

    return () => {
      unsubscribe();
    };
  }, [uid, queryClient]);

  const markAsRead = useCallback(async () => {
    if (!uid || isMarkingRead) return;
    setIsMarkingRead(true);
    try {
      await markNotificationsRead();
    } catch {
      // Best-effort mark-as-read; RTDB onValue remains source of truth
    } finally {
      setIsMarkingRead(false);
    }
  }, [uid, isMarkingRead]);

  return { unreadCount, isMarkingRead, markAsRead };
}

export function useNotifications(uid: string | undefined) {
  return useInfiniteQuery({
    queryKey: notificationKeys.list(uid),
    queryFn: ({ pageParam }) =>
      fetchNotifications({ limit: 20, cursor: pageParam }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: lastPage => lastPage.nextCursor ?? undefined,
    enabled: Boolean(uid),
  });
}

export function useMarkAllNotificationsRead(uid: string | undefined) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => markNotificationsRead(),
    onSuccess: () => {
      queryClient.setQueryData<InfiniteData<PaginatedNotifications>>(
        notificationKeys.list(uid),
        old => {
          if (!old) return old;
          return {
            ...old,
            pages: old.pages.map(page => ({
              ...page,
              items: page.items.map(item =>
                item.read ? item : { ...item, read: true },
              ),
            })),
          };
        },
      );
    },
  });
}

export function useMarkNotificationRead(uid: string | undefined) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (notificationId: string) =>
      markNotificationRead(notificationId),
    onMutate: notificationId => {
      queryClient.setQueryData<InfiniteData<PaginatedNotifications>>(
        notificationKeys.list(uid),
        old => {
          if (!old) return old;
          return {
            ...old,
            pages: old.pages.map(page => ({
              ...page,
              items: page.items.map(item =>
                item.id === notificationId ? { ...item, read: true } : item,
              ),
            })),
          };
        },
      );
    },
  });
}
