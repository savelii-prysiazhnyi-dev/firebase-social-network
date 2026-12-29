import { Timestamp } from 'firebase-admin/firestore';
import { expect } from 'vitest';
import { AccountDeletionWorker } from '../../src/account-deletion/account-deletion.worker.js';
import { deletionCollection } from '../../src/account-deletion/account-deletion.repository.js';
import type { TestAppContext } from './test-app.js';

// Emulate task dispatch, including the scheduled sweep after token expiry.
export async function drainDeletion(ctx: TestAppContext, uid: string) {
  const ref = ctx.firebase.firestore.collection(deletionCollection).doc(uid);
  const marker = ctx.firebase.database?.ref(`deletingUsers/${uid}`);
  const worker = ctx.app.get(AccountDeletionWorker);
  for (let attempt = 0; attempt < 40; attempt++) {
    const snapshot = await ref.get();
    expect(snapshot.exists).toBe(true);
    if (snapshot.get('status') === 'completed') {
      if (marker) expect((await marker.get()).exists()).toBe(false);
      await worker.process(uid);
      await ref.delete();
      return;
    }
    if (snapshot.get('stage') === 'final_reactions') {
      if (marker) expect((await marker.get()).val()).toBe(true);
      await ref.update({ recoverAt: Timestamp.fromMillis(0) });
    }
    await worker.process(uid);
  }
  throw new Error('Account deletion did not finish');
}
