import { drainDeletion } from './helpers/deletion.js';
import { AccountDeletionQueue } from '../src/account-deletion/account-deletion.queue.js';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type {
  PublicUserProfileResponse,
  UserProfileResponse,
} from '../src/users/dto/user.schemas.js';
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

async function signInWithPhoneEmulator(
  phoneNumber: string,
): Promise<{ uid: string; idToken: string }> {
  const host = process.env.FIREBASE_AUTH_EMULATOR_HOST;
  if (!host) {
    throw new Error('FIREBASE_AUTH_EMULATOR_HOST is not set');
  }
  const projectId = process.env.GCLOUD_PROJECT || 'demo-twitter-app';

  const sendRes = await fetch(
    `http://${host}/identitytoolkit.googleapis.com/v1/accounts:sendVerificationCode?key=demo-api-key`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ phoneNumber, recaptchaToken: 'fake' }),
    },
  );
  if (!sendRes.ok) {
    throw new Error(
      `Emulator sendVerificationCode failed: ${sendRes.status} ${await sendRes.text()}`,
    );
  }
  const { sessionInfo } = (await sendRes.json()) as { sessionInfo: string };

  const codesRes = await fetch(
    `http://${host}/emulator/v1/projects/${projectId}/verificationCodes`,
  );
  if (!codesRes.ok) {
    throw new Error(
      `Emulator verificationCodes fetch failed: ${codesRes.status} ${await codesRes.text()}`,
    );
  }
  const { verificationCodes } = (await codesRes.json()) as {
    verificationCodes: Array<{
      phoneNumber: string;
      code: string;
      sessionInfo: string;
    }>;
  };
  const match = verificationCodes.find(v => v.sessionInfo === sessionInfo);
  if (!match) {
    throw new Error(`No verification code found for session ${sessionInfo}`);
  }

  const verifyRes = await fetch(
    `http://${host}/identitytoolkit.googleapis.com/v1/accounts:signInWithPhoneNumber?key=demo-api-key`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sessionInfo, code: match.code }),
    },
  );
  if (!verifyRes.ok) {
    throw new Error(
      `Emulator signInWithPhoneNumber failed: ${verifyRes.status} ${await verifyRes.text()}`,
    );
  }
  const verified = (await verifyRes.json()) as {
    idToken: string;
    localId: string;
  };
  return { uid: verified.localId, idToken: verified.idToken };
}

describe('Users endpoints (e2e)', () => {
  let ctx: TestAppContext;
  let verifiedUid: string;
  let verifiedToken: string;
  let unverifiedUid: string;
  let unverifiedToken: string;

  beforeAll(async () => {
    ctx = await createTestApp();

    const suffix = Date.now().toString(36);
    const verifiedEmail = `verified-${suffix}@example.com`;
    const unverifiedEmail = `unverified-${suffix}@example.com`;
    const password = 'Password123!';

    const verifiedUser = await ctx.firebase.auth.createUser({
      email: verifiedEmail,
      password,
      emailVerified: true,
      displayName: 'Bobby Crown',
    });
    verifiedUid = verifiedUser.uid;
    verifiedToken = await signInWithEmulator(verifiedEmail, password);

    const unverifiedUser = await ctx.firebase.auth.createUser({
      email: unverifiedEmail,
      password,
      emailVerified: false,
      displayName: 'Unverified User',
    });
    unverifiedUid = unverifiedUser.uid;
    unverifiedToken = await signInWithEmulator(unverifiedEmail, password);
  });

  afterAll(async () => {
    if (!ctx) {
      return;
    }
    // Clean up any remaining test users
    for (const uid of [verifiedUid, unverifiedUid]) {
      try {
        await ctx.firebase.auth.deleteUser(uid);
      } catch {
        // Already deleted in tests
      }
    }
    await ctx.app.close();
  });

  it('rejects unauthenticated access to GET /api/users/me with 401', async () => {
    await request(ctx.app.getHttpServer()).get('/api/users/me').expect(401);
  });

  it('rejects unverified users on POST /api/users/sync with 403', async () => {
    await request(ctx.app.getHttpServer())
      .post('/api/users/sync')
      .set('Authorization', `Bearer ${unverifiedToken}`)
      .send({})
      .expect(403);
  });

  it('syncs, reads, updates profile, and exposes public profile without email', async () => {
    const server = ctx.app.getHttpServer();

    const syncRes = await request(server)
      .post('/api/users/sync')
      .set('Authorization', `Bearer ${verifiedToken}`)
      .send({ firstName: 'Bobby', lastName: 'Crown' })
      .expect(200);

    const synced = syncRes.body as UserProfileResponse;
    expect(synced.uid).toBe(verifiedUid);
    expect(synced.displayName).toBe('Bobby Crown');
    expect(synced.email).toContain('@example.com');

    const avatarPath = `avatars/${verifiedUid}/avatar.png`;
    const patchRes = await request(server)
      .patch('/api/users/me')
      .set('Authorization', `Bearer ${verifiedToken}`)
      .send({
        firstName: 'Robert',
        bio: 'Building Chirp on Firebase',
        photoURL: `http://127.0.0.1:9199/v0/b/demo-twitter-app.appspot.com/o/${encodeURIComponent(avatarPath)}?alt=media`,
        photoStoragePath: avatarPath,
      })
      .expect(200);

    const patched = patchRes.body as UserProfileResponse;
    expect(patched.firstName).toBe('Robert');
    expect(patched.displayName).toBe('Robert Crown');
    expect(patched.bio).toBe('Building Chirp on Firebase');

    // Reject cross-user avatar path
    await request(server)
      .patch('/api/users/me')
      .set('Authorization', `Bearer ${verifiedToken}`)
      .send({
        photoStoragePath: 'avatars/someone-else/avatar.png',
      })
      .expect(400);

    // Public profile works without auth and omits email
    const pubRes = await request(server)
      .get(`/api/users/${verifiedUid}`)
      .expect(200);

    const pub = pubRes.body as PublicUserProfileResponse & { email?: string };
    expect(pub.uid).toBe(verifiedUid);
    expect(pub.displayName).toBe('Robert Crown');
    expect(pub.email).toBeUndefined();
  });

  it('resumes interrupted cleanup without decrementing another user’s counters twice', async () => {
    const { auth, firestore } = ctx.firebase;
    const { uid } = await auth.createUser({});
    const post = firestore.collection('posts').doc();
    await post.set({ authorId: 'other', likesCount: 2 });
    await post
      .collection('reactions')
      .doc(uid)
      .set({ userId: uid, type: 'like' });
    await ctx.app.get(AccountDeletionQueue).request(uid);
    const failure = vi
      .spyOn(auth, 'deleteUser')
      .mockRejectedValueOnce(new Error('interrupted'));
    try {
      await expect(drainDeletion(ctx, uid)).rejects.toThrow('interrupted');
      expect((await auth.getUser(uid)).disabled).toBe(true);
      await drainDeletion(ctx, uid);
      expect((await post.get()).get('likesCount')).toBe(1);
    } finally {
      failure.mockRestore();
      await firestore.recursiveDelete(post);
    }
  });

  it('allows DELETE /api/users/me and cascades Firestore and Auth deletion', async () => {
    const server = ctx.app.getHttpServer();

    // Seed a post owned by verifiedUid to verify cascade deletion
    const postRef = ctx.firebase.firestore.collection('posts').doc();
    await postRef.set({
      authorId: verifiedUid,
      title: 'To be deleted',
      text: 'Cascade test',
    });

    await request(server)
      .delete('/api/users/me')
      .set('Authorization', `Bearer ${verifiedToken}`)
      .expect(202, { status: 'accepted' });
    expect((await postRef.get()).exists).toBe(true);
    await request(server)
      .post('/api/users/sync')
      .set('Authorization', `Bearer ${verifiedToken}`)
      .send({})
      .expect(403);
    await request(server)
      .delete('/api/users/me')
      .set('Authorization', `Bearer ${verifiedToken}`)
      .expect(202);
    await drainDeletion(ctx, verifiedUid);

    // Profile doc and owned post are gone
    const userSnap = await ctx.firebase.firestore
      .collection('users')
      .doc(verifiedUid)
      .get();
    expect(userSnap.exists).toBe(false);

    const postSnap = await postRef.get();
    expect(postSnap.exists).toBe(false);

    // Public profile now returns 404
    await request(server).get(`/api/users/${verifiedUid}`).expect(404);

    // Deleted user's previously issued JWT is immediately rejected (checkRevoked)
    await request(server)
      .get('/api/users/me')
      .set('Authorization', `Bearer ${verifiedToken}`)
      .expect(401);

    // Unverified user can also delete their own account (@AllowUnverified)
    await request(server)
      .delete('/api/users/me')
      .set('Authorization', `Bearer ${unverifiedToken}`)
      .expect(202, { status: 'accepted' });
    await drainDeletion(ctx, unverifiedUid);
  });

  it('updates counters and preserves reply threads on other users posts when deleting an account', async () => {
    const server = ctx.app.getHttpServer();
    const suffix = `${Date.now().toString(36)}-cascade`;
    const password = 'Password123!';

    const ownerEmail = `owner-${suffix}@example.com`;
    const actorEmail = `actor-${suffix}@example.com`;

    const owner = await ctx.firebase.auth.createUser({
      email: ownerEmail,
      password,
      emailVerified: true,
      displayName: 'Post Owner',
    });
    const actor = await ctx.firebase.auth.createUser({
      email: actorEmail,
      password,
      emailVerified: true,
      displayName: 'Deleting Actor',
    });

    const ownerToken = await signInWithEmulator(ownerEmail, password);
    const actorToken = await signInWithEmulator(actorEmail, password);

    try {
      await request(server)
        .post('/api/users/sync')
        .set('Authorization', `Bearer ${ownerToken}`)
        .send({})
        .expect(200);
      await request(server)
        .post('/api/users/sync')
        .set('Authorization', `Bearer ${actorToken}`)
        .send({})
        .expect(200);

      // Owner creates a post
      const postRes = await request(server)
        .post('/api/posts')
        .set('Authorization', `Bearer ${ownerToken}`)
        .send({ title: 'Owner Post', text: 'Body text' })
        .expect(201);
      const postId = (postRes.body as { id: string }).id;

      // Actor likes the post, posts a leaf comment, and posts a parent comment
      await request(server)
        .put(`/api/posts/${postId}/reaction`)
        .set('Authorization', `Bearer ${actorToken}`)
        .send({ type: 'like' })
        .expect(200);

      await request(server)
        .post(`/api/posts/${postId}/comments`)
        .set('Authorization', `Bearer ${actorToken}`)
        .send({ text: 'Leaf comment to hard-delete' })
        .expect(201);

      const parentCommentRes = await request(server)
        .post(`/api/posts/${postId}/comments`)
        .set('Authorization', `Bearer ${actorToken}`)
        .send({ text: 'Parent comment with reply' })
        .expect(201);
      const parentCommentId = (parentCommentRes.body as { id: string }).id;

      // Owner replies to actor's parent comment
      await request(server)
        .post(`/api/posts/${postId}/comments`)
        .set('Authorization', `Bearer ${ownerToken}`)
        .send({ text: 'Owner reply', parentCommentId })
        .expect(201);

      // Actor deletes their account
      await request(server)
        .delete('/api/users/me')
        .set('Authorization', `Bearer ${actorToken}`)
        .expect(202, { status: 'accepted' });
      await drainDeletion(ctx, actor.uid);

      // Verify post counters were decremented (like: 1->0, comments: 3->1 because actor's leaf & soft-deleted parent both decrement commentsCount)
      const afterPostRes = await request(server)
        .get(`/api/posts/${postId}`)
        .expect(200);
      const afterPost = afterPostRes.body as {
        likesCount: number;
        commentsCount: number;
      };
      expect(afterPost.likesCount).toBe(0);
      expect(afterPost.commentsCount).toBe(1);

      // Verify parent comment was soft-deleted so owner's reply is not orphaned
      const commentsRes = await request(server)
        .get(`/api/posts/${postId}/comments`)
        .expect(200);
      const comments = (
        commentsRes.body as {
          items: Array<{ id: string; isDeleted: boolean; text: string }>;
        }
      ).items;
      expect(comments).toHaveLength(1);
      expect(comments[0]).toMatchObject({
        id: parentCommentId,
        isDeleted: true,
        text: '[deleted]',
      });

      await request(server)
        .delete(`/api/posts/${postId}`)
        .set('Authorization', `Bearer ${ownerToken}`)
        .expect(204);
    } finally {
      for (const uid of [owner.uid, actor.uid]) {
        try {
          await ctx.firebase.auth.deleteUser(uid);
        } catch {
          // Ignore
        }
      }
      await ctx.firebase.firestore
        .collection('users')
        .doc(owner.uid)
        .delete()
        .catch(() => undefined);
    }
  });

  it('allows phone-verified users to sync profile, create posts, and delete their account', async () => {
    const server = ctx.app.getHttpServer();
    const digits = String(Date.now()).slice(-7);
    const phoneNumber = `+1650${digits}`;
    const phoneUser = await signInWithPhoneEmulator(phoneNumber);

    try {
      const syncRes = await request(server)
        .post('/api/users/sync')
        .set('Authorization', `Bearer ${phoneUser.idToken}`)
        .send({ firstName: 'Sam', lastName: 'Phone' })
        .expect(200);

      const synced = syncRes.body as UserProfileResponse;
      expect(synced.uid).toBe(phoneUser.uid);
      expect(synced.email).toBeNull();
      expect(synced.displayName).toBe('Sam Phone');

      const postRes = await request(server)
        .post('/api/posts')
        .set('Authorization', `Bearer ${phoneUser.idToken}`)
        .send({ title: 'Phone Post', text: 'Created via SMS sign-in' })
        .expect(201);
      expect((postRes.body as { authorId: string }).authorId).toBe(
        phoneUser.uid,
      );

      await request(server)
        .delete('/api/users/me')
        .set('Authorization', `Bearer ${phoneUser.idToken}`)
        .expect(202, { status: 'accepted' });
      await drainDeletion(ctx, phoneUser.uid);
    } finally {
      try {
        await ctx.firebase.auth.deleteUser(phoneUser.uid);
      } catch {
        // Already deleted
      }
    }
  });
});
