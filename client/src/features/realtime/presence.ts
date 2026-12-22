import { ref, serverTimestamp, set } from 'firebase/database';
import { rtdb } from '../../lib/firebase';

export async function setUserOffline(uid: string): Promise<void> {
  if (!rtdb || !uid) return;
  try {
    await set(ref(rtdb, `status/${uid}`), {
      state: 'offline',
      lastChanged: serverTimestamp(),
    });
  } catch {
    // Best-effort offline flip on sign-out
  }
}
