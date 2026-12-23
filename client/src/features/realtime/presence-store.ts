import { onValue, ref, type Unsubscribe } from 'firebase/database';
import { rtdb } from '../../lib/firebase';
import { isValidEpochMs, type PresenceState } from './lib/realtime-helpers';

export interface PresenceSnapshot {
  state: PresenceState | null;
  lastChanged: number | null;
}

const EMPTY_PRESENCE: PresenceSnapshot = Object.freeze({
  state: null,
  lastChanged: null,
});

interface PresenceEntry {
  snapshot: PresenceSnapshot;
  listeners: Set<() => void>;
  unsubscribe: Unsubscribe;
}

const entries = new Map<string, PresenceEntry>();

function notifyEntry(entry: PresenceEntry, next: PresenceSnapshot): void {
  if (
    entry.snapshot.state === next.state &&
    entry.snapshot.lastChanged === next.lastChanged
  ) {
    return;
  }
  entry.snapshot = next;
  for (const listener of entry.listeners) {
    listener();
  }
}

export function subscribePresence(
  uid: string | undefined,
  listener: () => void,
): () => void {
  if (!rtdb || !uid) {
    return () => {};
  }

  let entry = entries.get(uid);
  if (!entry) {
    const statusRef = ref(rtdb, `status/${uid}`);
    const newEntry: PresenceEntry = {
      snapshot: EMPTY_PRESENCE,
      listeners: new Set(),
      unsubscribe: () => {},
    };
    newEntry.unsubscribe = onValue(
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
          notifyEntry(newEntry, {
            state: val.state,
            lastChanged: val.lastChanged,
          });
        } else {
          notifyEntry(newEntry, EMPTY_PRESENCE);
        }
      },
      () => {
        notifyEntry(newEntry, EMPTY_PRESENCE);
      },
    );
    entries.set(uid, newEntry);
    entry = newEntry;
  }

  entry.listeners.add(listener);

  return () => {
    const current = entries.get(uid);
    if (!current) return;
    current.listeners.delete(listener);
    if (current.listeners.size === 0) {
      current.unsubscribe();
      entries.delete(uid);
    }
  };
}

export function getPresenceSnapshot(uid: string | undefined): PresenceSnapshot {
  if (!rtdb || !uid) {
    return EMPTY_PRESENCE;
  }
  return entries.get(uid)?.snapshot ?? EMPTY_PRESENCE;
}
