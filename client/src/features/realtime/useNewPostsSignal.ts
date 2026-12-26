import { onValue, ref } from 'firebase/database';
import { useCallback, useEffect, useRef, useState } from 'react';
import { rtdb } from '../../lib/firebase';

export function useNewPostsSignal(
  currentUid: string | null,
  resetKey: string,
): {
  hasNewPosts: boolean;
  acknowledge: () => void;
} {
  const baselinePostAtRef = useRef<number | null>(null);
  const latestSeenPostAtRef = useRef<number>(0);
  const [hasNewPosts, setHasNewPosts] = useState(false);

  useEffect(() => {
    baselinePostAtRef.current =
      latestSeenPostAtRef.current > 0 ? latestSeenPostAtRef.current : null;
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
        if (!val || typeof val.latestPostAt !== 'number') {
          if (baselinePostAtRef.current === null) {
            baselinePostAtRef.current = 0;
          }
          return;
        }

        latestSeenPostAtRef.current = Math.max(
          latestSeenPostAtRef.current,
          val.latestPostAt,
        );

        // Capture initial snapshot as baseline instead of comparing against skewed client Date.now()
        if (baselinePostAtRef.current === null) {
          baselinePostAtRef.current = val.latestPostAt;
          return;
        }

        if (
          val.latestPostAt > baselinePostAtRef.current &&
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
    baselinePostAtRef.current = latestSeenPostAtRef.current;
    setHasNewPosts(false);
  }, []);

  return { hasNewPosts, acknowledge };
}
