import { onDisconnect, ref, serverTimestamp, set } from 'firebase/database';
import { rtdb } from '../../lib/firebase';

export async function cancelPresenceOnDisconnect(uid: string): Promise<void> {
  if (!rtdb || !uid) return;
  try {
    await onDisconnect(ref(rtdb, `status/${uid}`)).cancel();
  } catch {
    // Best-effort cancel
  }
}

export async function setUserOffline(uid: string): Promise<void> {
  if (!rtdb || !uid) return;
  const statusRef = ref(rtdb, `status/${uid}`);
  try {
    await onDisconnect(statusRef).cancel();
  } catch {
    // Ignore cancel errors and proceed with offline write
  }
  try {
    await set(statusRef, {
      state: 'offline',
      lastChanged: serverTimestamp(),
    });
  } catch {
    // Best-effort offline flip on sign-out
  }
}
