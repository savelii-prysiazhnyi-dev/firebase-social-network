import {
  onDisconnect,
  onValue,
  ref,
  serverTimestamp,
  set,
} from 'firebase/database';
import { useCallback, useEffect, useSyncExternalStore } from 'react';
import { rtdb } from '../../lib/firebase';
import {
  getPresenceSnapshot,
  type PresenceSnapshot,
  subscribePresence,
} from './presence-store';

export function usePresenceSync(uid: string | null): void {
  useEffect(() => {
    if (!rtdb || !uid) return;

    let cancelled = false;
    const statusRef = ref(rtdb, `status/${uid}`);
    const connectedRef = ref(rtdb, '.info/connected');

    const unsubscribe = onValue(connectedRef, snapshot => {
      if (cancelled || snapshot.val() !== true) return;
      void onDisconnect(statusRef)
        .set({
          state: 'offline',
          lastChanged: serverTimestamp(),
        })
        .then(() => {
          if (cancelled) return;
          return set(statusRef, {
            state: 'online',
            lastChanged: serverTimestamp(),
          });
        })
        .catch(() => {
          // Best-effort presence sync
        });
    });

    return () => {
      cancelled = true;
      unsubscribe();
      void onDisconnect(statusRef)
        .cancel()
        .catch(() => {
          // Best-effort cancel
        });
    };
  }, [uid]);
}

export function useUserPresence(uid: string | undefined): PresenceSnapshot {
  const subscribe = useCallback(
    (onStoreChange: () => void) => subscribePresence(uid, onStoreChange),
    [uid],
  );
  const getSnapshot = useCallback(() => getPresenceSnapshot(uid), [uid]);

  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
}
