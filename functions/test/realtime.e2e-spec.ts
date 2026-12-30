import { drainDeletion } from './helpers/deletion.js';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { expectApiError } from './helpers/expect-api-error.js';
import { createTestApp, type TestAppContext } from './helpers/test-app.js';

async function signInWithEmulator(
  email: string,
  password: string,
): Promise<string> {
  const host = process.env.FIREBASE_AUTH_EMULATOR_HOST;
  if (!host) {
    throw new Error('FIREBASE_AUTH_EMULATOR_HOST is not set');
  }
  const res = await fetch(
    `http://${host}/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=demo-api-key`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password, returnSecureToken: true }),
    },
  );
  if (!res.ok) {
    throw new Error(
      `Emulator sign-in failed: ${res.status} ${await res.text()}`,
    );
  }
  const data = (await res.json()) as { idToken: string };
  return data.idToken;
}

describe('Realtime Database Integration (e2e)', () => {
  let ctx: TestAppContext;
  let aliceUid: string;
  let aliceToken: string;
  let bobUid: string;
  let bobToken: string;
  let createdPostId: string | null = null;

  beforeAll(async () => {
    ctx = await createTestApp();
    const suffix = Date.now().toString(36);
    const password = 'Password123!';

    const aliceEmail = `rtdb-alice-${suffix}@example.com`;
    const bobEmail = `rtdb-bob-${suffix}@example.com`;

    const alice = await ctx.firebase.auth.createUser({
      email: aliceEmail,
      password,
      displayName: 'Alice Realtime',
      emailVerified: true,
    });
    aliceUid = alice.uid;
    aliceToken = await signInWithEmulator(aliceEmail, password);

    const bob = await ctx.firebase.auth.createUser({
      email: bobEmail,
      password,
      displayName: 'Bob Realtime',
      emailVerified: true,
    });
    bobUid = bob.uid;
    bobToken = await signInWithEmulator(bobEmail, password);

    await request(ctx.app.getHttpServer())
      .post('/api/users/sync')
      .set('Authorization', `Bearer ${aliceToken}`)
      .send({})
      .expect(200);

    await request(ctx.app.getHttpServer())
      .post('/api/users/sync')
      .set('Authorization', `Bearer ${bobToken}`)
      .send({})
      .expect(200);
  });

  afterAll(async () => {
    if (!ctx) return;
    if (createdPostId) {
      try {
        await ctx.firebase.firestore.recursiveDelete(
          ctx.firebase.firestore.collection('posts').doc(createdPostId),
        );
      } catch {
        // Ignore
      }
    }
    for (const uid of [aliceUid, bobUid]) {
      try {
        await ctx.firebase.firestore.recursiveDelete(
          ctx.firebase.firestore.collection('users').doc(uid),
        );
      } catch {
        // Ignore
      }
      try {
        await ctx.firebase.database?.ref(`status/${uid}`).remove();
        await ctx.firebase.database?.ref(`notifications/${uid}`).remove();
      } catch {
        // Ignore
      }
      try {
        await ctx.firebase.auth.deleteUser(uid);
      } catch {
        // Ignore
      }
    }
    await ctx.app.close();
  });

  it('publishes feed signal on post create, increments notifications on non-self reaction/comment, and resets on POST /api/notifications/read', async () => {
    expect(ctx.firebase.database).toBeTruthy();
    const rtdb = ctx.firebase.database!;

    // 1. Alice creates a post → feed node updated
    const createRes = await request(ctx.app.getHttpServer())
      .post('/api/posts')
      .set('Authorization', `Bearer ${aliceToken}`)
      .send({
        title: 'RTDB Signal Post',
        text: 'Testing realtime feed and notification signals',
      })
      .expect(201);

    createdPostId = (createRes.body as { id: string }).id;

    const feedSnap = await rtdb.ref('feed').get();
    const feedVal = feedSnap.val() as {
      latestPostAt: number;
      latestPostAuthorId: string;
    };
    expect(feedVal.latestPostAuthorId).toBe(aliceUid);
    expect(typeof feedVal.latestPostAt).toBe('number');

    // 2. Alice likes her own post → no self-notification
    await request(ctx.app.getHttpServer())
      .put(`/api/posts/${createdPostId}/reaction`)
      .set('Authorization', `Bearer ${aliceToken}`)
      .send({ type: 'like' })
      .expect(200);

    const aliceNotifAfterSelf = await rtdb
      .ref(`notifications/${aliceUid}/unreadCount`)
      .get();
    expect(aliceNotifAfterSelf.val()).toBeNull();

    // 3. Bob likes Alice's post → unreadCount = 1
    await request(ctx.app.getHttpServer())
      .put(`/api/posts/${createdPostId}/reaction`)
      .set('Authorization', `Bearer ${bobToken}`)
      .send({ type: 'like' })
      .expect(200);

    const aliceNotifAfterLike = await rtdb
      .ref(`notifications/${aliceUid}/unreadCount`)
      .get();
    expect(aliceNotifAfterLike.val()).toBe(1);

    const react = async (type: string) =>
      request(ctx.app.getHttpServer())
        .put(`/api/posts/${createdPostId}/reaction`)
        .set('Authorization', `Bearer ${bobToken}`)
        .send({ type })
        .expect(200);
    await request(ctx.app.getHttpServer())
      .delete(`/api/posts/${createdPostId}/reaction`)
      .set('Authorization', `Bearer ${bobToken}`)
      .expect(200);
    await react('like');
    await react('dislike');
    await react('like');
    const badge = rtdb.ref(`notifications/${aliceUid}/unreadCount`);
    expect((await badge.get()).val()).toBe(1);

    // 4. Bob comments on Alice's post → unreadCount = 2
    await request(ctx.app.getHttpServer())
      .post(`/api/posts/${createdPostId}/comments`)
      .set('Authorization', `Bearer ${bobToken}`)
      .send({ text: 'Great realtime post!' })
      .expect(201);

    const aliceNotifAfterComment = await rtdb
      .ref(`notifications/${aliceUid}/unreadCount`)
      .get();
    expect(aliceNotifAfterComment.val()).toBe(2);

    // 4b. Alice lists notifications → receives both newest-first with hydrated actor
    const listRes = await request(ctx.app.getHttpServer())
      .get('/api/notifications?limit=10')
      .set('Authorization', `Bearer ${aliceToken}`)
      .expect(200);
    const listBody = listRes.body as {
      items: Array<{
        id: string;
        type: string;
        postId: string;
        postTitle: string;
        commentPreview: string | null;
        read: boolean;
        actor: { uid: string; displayName: string };
      }>;
      nextCursor: string | null;
    };
    expect(listBody.items).toHaveLength(2);
    expect(listBody.items[0].type).toBe('comment');
    expect(listBody.items[0].postId).toBe(createdPostId);
    expect(listBody.items[0].postTitle).toBe('RTDB Signal Post');
    expect(listBody.items[0].commentPreview).toBe('Great realtime post!');
    expect(listBody.items[0].actor.uid).toBe(bobUid);
    expect(listBody.items[0].actor.displayName).toBe('Bob Realtime');
    expect(listBody.items[0].read).toBe(false);
    expect(listBody.items[1].type).toBe('like');
    expect(listBody.items[1].read).toBe(false);

    await request(ctx.app.getHttpServer())
      .get('/api/notifications?cursor=e30')
      .set('Authorization', `Bearer ${aliceToken}`)
      .expect(expectApiError(400, 'Bad Request', 'Invalid pagination cursor'));

    const firstPage = (
      await request(ctx.app.getHttpServer())
        .get('/api/notifications?limit=1')
        .set('Authorization', `Bearer ${aliceToken}`)
        .expect(200)
    ).body as typeof listBody;
    expect(firstPage.nextCursor).toBeTruthy();
    const secondPage = (
      await request(ctx.app.getHttpServer())
        .get('/api/notifications')
        .query({ limit: 1, cursor: firstPage.nextCursor })
        .set('Authorization', `Bearer ${aliceToken}`)
        .expect(200)
    ).body as typeof listBody;
    expect(firstPage.items.map(item => item.id)).toEqual([
      listBody.items[0].id,
    ]);
    expect(secondPage.items.map(item => item.id)).toEqual([
      listBody.items[1].id,
    ]);

    // 4c. Alice marks a single notification read → unreadCount = 1
    await request(ctx.app.getHttpServer())
      .post(`/api/notifications/${listBody.items[0].id}/read`)
      .set('Authorization', `Bearer ${aliceToken}`)
      .expect(200);

    const aliceNotifAfterSingleRead = await rtdb
      .ref(`notifications/${aliceUid}/unreadCount`)
      .get();
    expect(aliceNotifAfterSingleRead.val()).toBe(1);

    // 5. Alice marks all notifications as read → unreadCount = 0 and all items read
    const markReadRes = await request(ctx.app.getHttpServer())
      .post('/api/notifications/read')
      .set('Authorization', `Bearer ${aliceToken}`)
      .expect(200);
    expect(markReadRes.body).toEqual({ unreadCount: 0 });

    const aliceNotifAfterRead = await rtdb
      .ref(`notifications/${aliceUid}/unreadCount`)
      .get();
    expect(aliceNotifAfterRead.val()).toBe(0);

    const listAfterReadRes = await request(ctx.app.getHttpServer())
      .get('/api/notifications')
      .set('Authorization', `Bearer ${aliceToken}`)
      .expect(200);
    const listAfterRead = listAfterReadRes.body as {
      items: Array<{ read: boolean }>;
    };
    expect(listAfterRead.items.every(item => item.read)).toBe(true);

    const history = ctx.firebase.firestore
      .collection('users')
      .doc(aliceUid)
      .collection('notifications');
    const entry = history.doc(listBody.items[1].id);
    const original = (await entry.get()).get('createdAt') as unknown;
    await react('dislike');
    expect((await entry.get()).data()).toMatchObject({
      type: 'dislike',
      read: true,
      createdAt: original,
    });
    expect((await badge.get()).val()).toBe(0);
    await entry.update({ createdAt: new Date(Date.now() - 86400000) });
    await react('like');
    expect((await entry.get()).get('read')).toBe(false);
    expect((await badge.get()).val()).toBe(1);
    expect((await history.get()).size).toBe(2);

    // 6. Seed status/{bobUid} and delete Bob's account → RTDB nodes cleaned up
    await rtdb
      .ref(`status/${bobUid}`)
      .set({ state: 'online', lastChanged: Date.now() });

    await request(ctx.app.getHttpServer())
      .delete('/api/users/me')
      .set('Authorization', `Bearer ${bobToken}`)
      .expect(202, { status: 'accepted' });
    await drainDeletion(ctx, bobUid);

    const bobStatusAfterDelete = await rtdb.ref(`status/${bobUid}`).get();
    expect(bobStatusAfterDelete.exists()).toBe(false);
  });
});
