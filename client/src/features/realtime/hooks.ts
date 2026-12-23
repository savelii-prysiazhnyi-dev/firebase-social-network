import {
  type InfiniteData,
  useInfiniteQuery,
  useMutation,
  useQueryClient,
} from '@tanstack/react-query';
import {
  onDisconnect,
  onValue,
  ref,
  remove,
  serverTimestamp,
  set,
} from 'firebase/database';
import { useCallback, useEffect, useRef, useState } from 'react';
import { rtdb } from '../../lib/firebase';
import {
  fetchNotifications,
  markNotificationRead,
  markNotificationsRead,
} from './api';
import {
  filterActiveTypers,
  isValidEpochMs,
  type PresenceState,
  TYPING_STALE_MS,
} from './lib/realtime-helpers';
import type { PaginatedNotifications } from './types';

export const notificationKeys = {
  all: ['notifications'] as const,
  list: (uid: string | undefined) =>
    [...notificationKeys.all, 'list', uid ?? 'anon'] as const,
};

const TYPING_THROTTLE_MS = 2_500;
const TYPING_INACTIVITY_MS = 5_000;

export function usePresenceSync(uid: string | null): void {
  useEffect(() => {
    if (!rtdb || !uid) return;

    const statusRef = ref(rtdb, `status/${uid}`);
    const connectedRef = ref(rtdb, '.info/connected');

    const unsubscribe = onValue(connectedRef, snapshot => {
      if (snapshot.val() !== true) return;
      void onDisconnect(statusRef)
        .set({
          state: 'offline',
          lastChanged: serverTimestamp(),
        })
        .then(() =>
          set(statusRef, {
            state: 'online',
            lastChanged: serverTimestamp(),
          }),
        )
        .catch(() => {
          // Best-effort presence sync
        });
    });

    return () => {
      unsubscribe();
    };
  }, [uid]);
}

export function useUserPresence(uid: string | undefined): {
  state: PresenceState | null;
  lastChanged: number | null;
} {
  const [presence, setPresence] = useState<{
    state: PresenceState | null;
    lastChanged: number | null;
  }>({ state: null, lastChanged: null });

  useEffect(() => {
    if (!rtdb || !uid) {
      setPresence({ state: null, lastChanged: null });
      return;
    }

    const statusRef = ref(rtdb, `status/${uid}`);
    const unsubscribe = onValue(
      statusRef,
      snapshot => {
        const val = snapshot.val() as {
          state?: unknown;
          lastChanged?: unknown;
        } | null;
        if (
          val &&
          (val.state === 'online' || val.state === 'offline') &&
          isValidEpochMs(val.lastChanged)
        ) {
          setPresence({ state: val.state, lastChanged: val.lastChanged });
        } else {
          setPresence({ state: null, lastChanged: null });
        }
      },
      () => {
        setPresence({ state: null, lastChanged: null });
      },
    );

    return () => {
      unsubscribe();
    };
  }, [uid]);

  return presence;
}

export function useNewPostsSignal(
  currentUid: string | null,
  resetKey: string,
): {
  hasNewPosts: boolean;
  acknowledge: () => void;
} {
  const loadedAtRef = useRef<number>(Date.now());
  const [hasNewPosts, setHasNewPosts] = useState(false);

  useEffect(() => {
    loadedAtRef.current = Date.now();
    setHasNewPosts(false);
  }, [resetKey]);

  useEffect(() => {
    if (!rtdb) return;

    const feedRef = ref(rtdb, 'feed');
    const unsubscribe = onValue(
      feedRef,
      snapshot => {
        const val = snapshot.val() as {
          latestPostAt?: unknown;
          latestPostAuthorId?: unknown;
        } | null;
        if (
          val &&
          typeof val.latestPostAt === 'number' &&
          val.latestPostAt > loadedAtRef.current &&
          val.latestPostAuthorId !== currentUid
        ) {
          setHasNewPosts(true);
        }
      },
      () => {
        // Ignore RTDB read errors
      },
    );

    return () => {
      unsubscribe();
    };
  }, [currentUid]);

  const acknowledge = useCallback(() => {
    loadedAtRef.current = Date.now();
    setHasNewPosts(false);
  }, []);

  return { hasNewPosts, acknowledge };
}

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
      setUnreadCount(0);
    } catch {
      // Best-effort mark-as-read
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

export function useTypingBroadcast(
  postId: string,
  uid: string | null,
  enabled: boolean,
  displayName: string,
): {
  notifyTyping: () => void;
  stopTyping: () => void;
} {
  const lastSentRef = useRef<number>(0);
  const timeoutRef = useRef<number | null>(null);
  const isTypingRef = useRef(false);

  const stopTyping = useCallback(() => {
    if (timeoutRef.current !== null) {
      window.clearTimeout(timeoutRef.current);
      timeoutRef.current = null;
    }
    if (!isTypingRef.current || !rtdb || !uid) return;
    isTypingRef.current = false;
    lastSentRef.current = 0;
    void remove(ref(rtdb, `typing/${postId}/${uid}`)).catch(() => {
      // Best-effort cleanup
    });
  }, [postId, uid]);

  const notifyTyping = useCallback(() => {
    if (!enabled || !rtdb || !uid) return;

    if (timeoutRef.current !== null) {
      window.clearTimeout(timeoutRef.current);
    }
    timeoutRef.current = window.setTimeout(() => {
      stopTyping();
    }, TYPING_INACTIVITY_MS);

    const now = Date.now();
    if (isTypingRef.current && now - lastSentRef.current < TYPING_THROTTLE_MS) {
      return;
    }

    lastSentRef.current = now;
    isTypingRef.current = true;
    const typingRef = ref(rtdb, `typing/${postId}/${uid}`);
    const safeName = (displayName.trim() || 'Someone').slice(0, 100);

    void onDisconnect(typingRef)
      .remove()
      .then(() =>
        set(typingRef, {
          displayName: safeName,
          updatedAt: serverTimestamp(),
        }),
      )
      .catch(() => {
        // Best-effort typing signal
      });
  }, [enabled, postId, uid, displayName, stopTyping]);

  useEffect(() => {
    return () => {
      stopTyping();
    };
  }, [stopTyping]);

  return { notifyTyping, stopTyping };
}

export function useTypingViewers(
  postId: string,
  selfUid: string | null,
): string[] {
  const [rawEntries, setRawEntries] = useState<Record<string, unknown> | null>(
    null,
  );
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  useEffect(() => {
    if (!rtdb || !postId) {
      setRawEntries(null);
      return;
    }

    const typingPostRef = ref(rtdb, `typing/${postId}`);
    const unsubscribe = onValue(
      typingPostRef,
      snapshot => {
        const val = snapshot.val() as Record<string, unknown> | null;
        setRawEntries(val);
        setNowMs(Date.now());
      },
      () => {
        setRawEntries(null);
      },
    );

    return () => {
      unsubscribe();
    };
  }, [postId]);

  const activeNames = filterActiveTypers(rawEntries, selfUid, nowMs);

  useEffect(() => {
    if (!rawEntries || Object.keys(rawEntries).length === 0) {
      return;
    }
    const interval = window.setInterval(
      () => {
        setNowMs(Date.now());
      },
      Math.floor(TYPING_STALE_MS / 2),
    );

    return () => {
      window.clearInterval(interval);
    };
  }, [rawEntries]);

  return activeNames;
}
