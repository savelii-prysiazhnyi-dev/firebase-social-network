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
import { filterActiveTypers, TYPING_STALE_MS } from './lib/realtime-helpers';

const TYPING_THROTTLE_MS = 2_500;
const TYPING_INACTIVITY_MS = 5_000;

let serverTimeOffsetMs = 0;
let offsetSubscribed = false;

function ensureServerTimeOffset(): void {
  if (offsetSubscribed || !rtdb) return;
  offsetSubscribed = true;
  onValue(
    ref(rtdb, '.info/serverTimeOffset'),
    snapshot => {
      const val: unknown = snapshot.val();
      if (typeof val === 'number' && Number.isFinite(val)) {
        serverTimeOffsetMs = val;
      }
    },
    () => {
      // Ignore offset read errors
    },
  );
}

function getServerNow(): number {
  ensureServerTimeOffset();
  return Date.now() + serverTimeOffsetMs;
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
  const genRef = useRef(0);

  const stopTyping = useCallback(() => {
    genRef.current += 1;
    if (timeoutRef.current !== null) {
      window.clearTimeout(timeoutRef.current);
      timeoutRef.current = null;
    }
    if (!isTypingRef.current || !rtdb || !uid) return;
    isTypingRef.current = false;
    lastSentRef.current = 0;
    const typingRef = ref(rtdb, `typing/${postId}/${uid}`);
    void onDisconnect(typingRef)
      .cancel()
      .catch(() => {
        // Ignore cancel errors
      });
    void remove(typingRef).catch(() => {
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
    const generation = ++genRef.current;
    const typingRef = ref(rtdb, `typing/${postId}/${uid}`);
    const safeName = (displayName.trim() || 'Someone').slice(0, 100);

    void onDisconnect(typingRef)
      .remove()
      .then(() => {
        if (genRef.current !== generation) return;
        return set(typingRef, {
          displayName: safeName,
          updatedAt: serverTimestamp(),
        });
      })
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
  const [nowMs, setNowMs] = useState<number>(() => getServerNow());

  useEffect(() => {
    if (!rtdb || !postId) {
      setRawEntries(null);
      return;
    }

    ensureServerTimeOffset();
    const typingPostRef = ref(rtdb, `typing/${postId}`);
    const unsubscribe = onValue(
      typingPostRef,
      snapshot => {
        const val = snapshot.val() as Record<string, unknown> | null;
        setRawEntries(val);
        setNowMs(getServerNow());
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
  const hasActiveTypers = activeNames.length > 0;

  useEffect(() => {
    if (!hasActiveTypers) {
      return;
    }
    const interval = window.setInterval(
      () => {
        setNowMs(getServerNow());
      },
      Math.floor(TYPING_STALE_MS / 2),
    );

    return () => {
      window.clearInterval(interval);
    };
  }, [hasActiveTypers]);

  return activeNames;
}
