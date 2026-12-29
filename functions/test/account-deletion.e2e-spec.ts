import { randomUUID } from 'node:crypto';
import { Timestamp } from 'firebase-admin/firestore';
import { it, expect } from 'vitest';
import {
  AccountDeletionRepository,
  deletionCollection,
} from '../src/account-deletion/account-deletion.repository.js';
import { createTestApp } from './helpers/test-app.js';

it('deduplicates requests and fences stale workers after lease recovery', async () => {
  const ctx = await createTestApp();
  const jobs = new AccountDeletionRepository(ctx.firebase);
  const uid = randomUUID();
  const ref = ctx.firebase.firestore.collection(deletionCollection).doc(uid);
  try {
    expect(await jobs.request(uid)).toBe(true);
    expect(await jobs.request(uid)).toBe(false);
    const first = await jobs.claim(uid);
    if (!first) throw new Error('Missing first claim');
    expect(await jobs.claim(uid)).toBeNull();
    expect(await jobs.due()).not.toContain(uid);
    await ref.update({ recoverAt: Timestamp.fromMillis(0) });
    expect(await jobs.due()).toContain(uid);
    const next = await jobs.claim(uid);
    if (!next) throw new Error('Missing recovered claim');
    expect(await jobs.release(first, 'advance')).toBeNull();
    expect(await jobs.release(next, 'retry')).toBe('disable_auth');
    const retry = await jobs.claim(uid);
    if (!retry) throw new Error('Missing retry');
    expect(await jobs.release(retry, 'advance')).toBe('reactions');
    expect((await ref.get()).get('attempts')).toBe(0);
  } finally {
    await ref.delete();
    await ctx.app.close();
  }
});
