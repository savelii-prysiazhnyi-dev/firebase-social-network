import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type {
  PaginatedPostsResponse,
  PostResponse,
} from '../src/posts/dto/post.schemas.js';
import type { ReactionMutationResponse } from '../src/reactions/dto/reaction.schemas.js';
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

describe('Reactions & Ranked Feed endpoints (e2e)', () => {
  let ctx: TestAppContext;
  const userUids: string[] = [];
  const userTokens: string[] = [];
  let unverifiedUid: string;
  let unverifiedToken: string;
  const createdPostIds: string[] = [];

  beforeAll(async () => {
    ctx = await createTestApp();
    const suffix = Date.now().toString(36);
    const password = 'Password123!';
    const server = ctx.app.getHttpServer();

    // Create 4 verified users for concurrent reaction testing
    for (let i = 0; i < 4; i += 1) {
      const email = `react-u${i}-${suffix}@example.com`;
      const created = await ctx.firebase.auth.createUser({
        email,
        password,
        emailVerified: true,
        displayName: `Reactor ${i}`,
      });
      userUids.push(created.uid);
      const token = await signInWithEmulator(email, password);
      userTokens.push(token);

      await request(server)
        .post('/api/users/sync')
        .set('Authorization', `Bearer ${token}`)
        .send({ firstName: 'Reactor', lastName: `${i}` })
        .expect(200);
    }

    const unverifiedEmail = `react-unverified-${suffix}@example.com`;
    const unverified = await ctx.firebase.auth.createUser({
      email: unverifiedEmail,
      password,
      emailVerified: false,
      displayName: 'Unverified Reactor',
    });
    unverifiedUid = unverified.uid;
    unverifiedToken = await signInWithEmulator(unverifiedEmail, password);
  });

  afterAll(async () => {
    if (!ctx) {
      return;
    }
    for (const postId of createdPostIds) {
      try {
        await ctx.firebase.firestore.recursiveDelete(
          ctx.firebase.firestore.collection('posts').doc(postId),
        );
      } catch {
        // Ignore
      }
    }
    for (const uid of [...userUids, unverifiedUid]) {
      try {
        await ctx.firebase.firestore.collection('users').doc(uid).delete();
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

  it('rejects unauthenticated (401), unverified (403), and missing post (404)', async () => {
    const server = ctx.app.getHttpServer();

    await request(server)
      .put('/api/posts/non-existent/reaction')
      .send({ type: 'like' })
      .expect(401);

    await request(server)
      .put('/api/posts/non-existent/reaction')
      .set('Authorization', `Bearer ${unverifiedToken}`)
      .send({ type: 'like' })
      .expect(403);

    await request(server)
      .put('/api/posts/non-existent/reaction')
      .set('Authorization', `Bearer ${userTokens[0]}`)
      .send({ type: 'like' })
      .expect(expectApiError(404, 'Not Found', 'Post not found'));

    await request(server)
      .delete('/api/posts/non-existent/reaction')
      .set('Authorization', `Bearer ${userTokens[0]}`)
      .expect(expectApiError(404, 'Not Found', 'Post not found'));
  });

  it('enforces mutual exclusivity, updates hotScore, and hydrates myReaction', async () => {
    const server = ctx.app.getHttpServer();

    const createRes = await request(server)
      .post('/api/posts')
      .set('Authorization', `Bearer ${userTokens[0]}`)
      .send({
        title: 'Reaction lifecycle test',
        text: 'Testing like -> dislike -> remove',
      })
      .expect(201);
    const post = createRes.body as PostResponse;
    createdPostIds.push(post.id);

    await request(server)
      .delete(`/api/posts/${post.id}/reaction`)
      .set('Authorization', `Bearer ${userTokens[0]}`)
      .expect(204);

    // 1. Like
    const likeRes = await request(server)
      .put(`/api/posts/${post.id}/reaction`)
      .set('Authorization', `Bearer ${userTokens[0]}`)
      .send({ type: 'like' })
      .expect(200);
    const liked = likeRes.body as ReactionMutationResponse;
    expect(liked.myReaction).toBe('like');
    expect(liked.likesCount).toBe(1);
    expect(liked.dislikesCount).toBe(0);

    // 2. Idempotent repeated like keeps count at 1
    const repeatLikeRes = await request(server)
      .put(`/api/posts/${post.id}/reaction`)
      .set('Authorization', `Bearer ${userTokens[0]}`)
      .send({ type: 'like' })
      .expect(200);
    expect((repeatLikeRes.body as ReactionMutationResponse).likesCount).toBe(1);

    // 3. Verify myReaction hydrated for signed-in user and null for guest
    const authedDetail = (
      await request(server)
        .get(`/api/posts/${post.id}`)
        .set('Authorization', `Bearer ${userTokens[0]}`)
        .expect(200)
    ).body as PostResponse;
    expect(authedDetail.myReaction).toBe('like');

    const guestDetail = (
      await request(server).get(`/api/posts/${post.id}`).expect(200)
    ).body as PostResponse;
    expect(guestDetail.myReaction).toBeNull();

    // 4. Switch like -> dislike (mutually exclusive)
    const dislikeRes = await request(server)
      .put(`/api/posts/${post.id}/reaction`)
      .set('Authorization', `Bearer ${userTokens[0]}`)
      .send({ type: 'dislike' })
      .expect(200);
    const disliked = dislikeRes.body as ReactionMutationResponse;
    expect(disliked.myReaction).toBe('dislike');
    expect(disliked.likesCount).toBe(0);
    expect(disliked.dislikesCount).toBe(1);

    // 5. Remove reaction (204) + idempotent second DELETE (204)
    await request(server)
      .delete(`/api/posts/${post.id}/reaction`)
      .set('Authorization', `Bearer ${userTokens[0]}`)
      .expect(204);

    await request(server)
      .delete(`/api/posts/${post.id}/reaction`)
      .set('Authorization', `Bearer ${userTokens[0]}`)
      .expect(204);

    const afterDelete = (
      await request(server)
        .get(`/api/posts/${post.id}`)
        .set('Authorization', `Bearer ${userTokens[0]}`)
        .expect(200)
    ).body as PostResponse;
    expect(afterDelete.likesCount).toBe(0);
    expect(afterDelete.dislikesCount).toBe(0);
    expect(afterDelete.myReaction).toBeNull();
  });

  it('maintains exact counts under concurrent Promise.all reactions and ranks hot feed', async () => {
    const server = ctx.app.getHttpServer();

    const postARes = await request(server)
      .post('/api/posts')
      .set('Authorization', `Bearer ${userTokens[0]}`)
      .send({ title: 'Hot Post A', text: 'Will receive 3 likes and 1 dislike' })
      .expect(201);
    const postA = postARes.body as PostResponse;
    createdPostIds.push(postA.id);

    const postBRes = await request(server)
      .post('/api/posts')
      .set('Authorization', `Bearer ${userTokens[0]}`)
      .send({ title: 'Quiet Post B', text: 'Newer but 0 likes' })
      .expect(201);
    const postB = postBRes.body as PostResponse;
    createdPostIds.push(postB.id);

    // Fire 4 concurrent reactions from 4 distinct users on postA (3 likes, 1 dislike)
    const results = await Promise.all([
      request(server)
        .put(`/api/posts/${postA.id}/reaction`)
        .set('Authorization', `Bearer ${userTokens[0]}`)
        .send({ type: 'like' }),
      request(server)
        .put(`/api/posts/${postA.id}/reaction`)
        .set('Authorization', `Bearer ${userTokens[1]}`)
        .send({ type: 'like' }),
      request(server)
        .put(`/api/posts/${postA.id}/reaction`)
        .set('Authorization', `Bearer ${userTokens[2]}`)
        .send({ type: 'like' }),
      request(server)
        .put(`/api/posts/${postA.id}/reaction`)
        .set('Authorization', `Bearer ${userTokens[3]}`)
        .send({ type: 'dislike' }),
    ]);

    for (const res of results) {
      expect(res.status).toBe(200);
    }

    const updatedA = (
      await request(server)
        .get(`/api/posts/${postA.id}`)
        .set('Authorization', `Bearer ${userTokens[3]}`)
        .expect(200)
    ).body as PostResponse;
    expect(updatedA.likesCount).toBe(3);
    expect(updatedA.dislikesCount).toBe(1);
    expect(updatedA.myReaction).toBe('dislike');
    expect(updatedA.hotScore).toBeGreaterThan(postB.hotScore);

    // Hot feed should rank postA ahead of newer postB
    const hotFeed = (
      await request(server)
        .get('/api/posts?sort=hot&limit=20')
        .set('Authorization', `Bearer ${userTokens[0]}`)
        .expect(200)
    ).body as PaginatedPostsResponse;

    const indexA = hotFeed.items.findIndex(item => item.id === postA.id);
    const indexB = hotFeed.items.findIndex(item => item.id === postB.id);
    expect(indexA).toBeGreaterThanOrEqual(0);
    expect(indexB).toBeGreaterThanOrEqual(0);
    expect(indexA).toBeLessThan(indexB);
    expect(hotFeed.items[indexA].myReaction).toBe('like');
  });
});
