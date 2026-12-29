import { AccountDeletionQueue } from '../src/account-deletion/account-deletion.queue.js';
import { randomUUID } from 'node:crypto';
import { Timestamp } from 'firebase-admin/firestore';
import { it, expect, vi } from 'vitest';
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
    expect(
      await jobs.release(next, 'retry', {
        code: 'auth/network-request-failed',
        message: 'private details',
      }),
    ).toBe('disable_auth');
    const failed = (await ref.get()).data();
    expect(failed).toMatchObject({
      lastFailedStage: 'disable_auth',
      lastErrorCode: 'auth/network-request-failed',
    });
    expect(failed?.lastFailedAt).toBeInstanceOf(Timestamp);
    expect(JSON.stringify(failed)).not.toContain('private details');
    const retry = await jobs.claim(uid);
    if (!retry) throw new Error('Missing retry');
    expect(await jobs.release(retry, 'advance')).toBe('reactions');
    expect((await ref.get()).get('attempts')).toBe(0);
  } finally {
    await ref.delete();
    await ctx.app.close();
  }
});

it('recovers failed initial dispatch and quarantines exhausted jobs', async () => {
  const ctx = await createTestApp();
  const queue = ctx.app.get(AccountDeletionQueue);
  const jobs = ctx.app.get(AccountDeletionRepository);
  const uid = randomUUID();
  const ref = ctx.firebase.firestore.collection(deletionCollection).doc(uid);
  const dispatch = vi
    .spyOn(queue, 'enqueue')
    .mockRejectedValueOnce(new Error('unavailable'))
    .mockResolvedValue(undefined);
  try {
    await queue.request(uid);
    expect((await ref.get()).get('status')).toBe('pending');
    dispatch.mockClear();
    await queue.recover();
    expect(dispatch).toHaveBeenCalledWith(uid);
    await ref.update({ attempts: 10 });
    expect(await jobs.claim(uid)).toBeNull();
    expect((await ref.get()).get('status')).toBe('failed');
    expect(await jobs.due()).not.toContain(uid);
  } finally {
    dispatch.mockRestore();
    await ctx.firebase.database?.ref(`deletingUsers/${uid}`).remove();
    await ref.delete();
    await ctx.app.close();
  }
});
