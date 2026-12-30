import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type {
  CommentResponse,
  PaginatedCommentsResponse,
} from '../src/comments/dto/comment.schemas.js';
import type { PostResponse } from '../src/posts/dto/post.schemas.js';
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

describe('Comments & Replies endpoints (e2e)', () => {
  let ctx: TestAppContext;
  let aliceUid: string;
  let aliceToken: string;
  let bobUid: string;
  let bobToken: string;
  const createdPostIds: string[] = [];

  beforeAll(async () => {
    ctx = await createTestApp();
    const suffix = Date.now().toString(36);
    const password = 'Password123!';
    const server = ctx.app.getHttpServer();

    const aliceEmail = `comments-alice-${suffix}@example.com`;
    const bobEmail = `comments-bob-${suffix}@example.com`;

    const alice = await ctx.firebase.auth.createUser({
      email: aliceEmail,
      password,
      emailVerified: true,
      displayName: 'Alice Commenter',
    });
    aliceUid = alice.uid;
    aliceToken = await signInWithEmulator(aliceEmail, password);

    const bob = await ctx.firebase.auth.createUser({
      email: bobEmail,
      password,
      emailVerified: true,
      displayName: 'Bob Replier',
    });
    bobUid = bob.uid;
    bobToken = await signInWithEmulator(bobEmail, password);

    await request(server)
      .post('/api/users/sync')
      .set('Authorization', `Bearer ${aliceToken}`)
      .send({ firstName: 'Alice', lastName: 'Commenter' })
      .expect(200);
    await request(server)
      .post('/api/users/sync')
      .set('Authorization', `Bearer ${bobToken}`)
      .send({ firstName: 'Bob', lastName: 'Replier' })
      .expect(200);
  });

  afterAll(async () => {
    if (!ctx) return;
    for (const postId of createdPostIds) {
      try {
        await ctx.firebase.firestore.recursiveDelete(
          ctx.firebase.firestore.collection('posts').doc(postId),
        );
      } catch {
        // Ignore
      }
    }
    for (const uid of [aliceUid, bobUid]) {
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

  it('rejects unauthenticated writes (401) and missing posts (404)', async () => {
    const server = ctx.app.getHttpServer();

    await request(server)
      .post('/api/posts/missing/comments')
      .send({ text: 'Anon' })
      .expect(401);

    await request(server)
      .get('/api/posts/missing/comments')
      .expect(expectApiError(404, 'Not Found', 'Post not found'));

    await request(server)
      .post('/api/posts/missing/comments')
      .set('Authorization', `Bearer ${aliceToken}`)
      .send({ text: 'No post' })
      .expect(expectApiError(404, 'Not Found', 'Post not found'));
  });

  it('supports create, reply, edit, soft-delete parent with replies, and hard-delete cleanup', async () => {
    const server = ctx.app.getHttpServer();

    const post = (
      await request(server)
        .post('/api/posts')
        .set('Authorization', `Bearer ${aliceToken}`)
        .send({ title: 'Comment Thread Test', text: 'Discuss below' })
        .expect(201)
    ).body as PostResponse;
    createdPostIds.push(post.id);

    await request(server)
      .get(`/api/posts/${post.id}/comments?cursor=e30`)
      .expect(expectApiError(400, 'Bad Request', 'Invalid pagination cursor'));

    await request(server)
      .post(`/api/posts/${post.id}/comments`)
      .set('Authorization', `Bearer ${aliceToken}`)
      .send({ text: 'Missing parent', parentCommentId: 'missing-parent' })
      .expect(expectApiError(404, 'Not Found', 'Parent comment not found'));

    await request(server)
      .patch(`/api/posts/${post.id}/comments/missing-comment`)
      .set('Authorization', `Bearer ${aliceToken}`)
      .send({ text: 'Missing target' })
      .expect(expectApiError(404, 'Not Found', 'Comment not found'));

    await request(server)
      .delete(`/api/posts/${post.id}/comments/missing-comment`)
      .set('Authorization', `Bearer ${aliceToken}`)
      .expect(expectApiError(404, 'Not Found', 'Comment not found'));

    // 1. Alice creates top-level comment
    const topComment = (
      await request(server)
        .post(`/api/posts/${post.id}/comments`)
        .set('Authorization', `Bearer ${aliceToken}`)
        .send({ text: 'First top-level comment' })
        .expect(201)
    ).body as CommentResponse;
    expect(topComment.author?.displayName).toBe('Alice Commenter');
    expect(topComment.parentCommentId).toBeNull();
    expect(topComment.repliesCount).toBe(0);

    // 2. Bob replies to Alice's comment
    const reply = (
      await request(server)
        .post(`/api/posts/${post.id}/comments`)
        .set('Authorization', `Bearer ${bobToken}`)
        .send({ text: 'Reply from Bob', parentCommentId: topComment.id })
        .expect(201)
    ).body as CommentResponse;
    expect(reply.parentCommentId).toBe(topComment.id);
    expect(reply.author?.displayName).toBe('Bob Replier');

    // 3. Reject reply-to-reply (400)
    await request(server)
      .post(`/api/posts/${post.id}/comments`)
      .set('Authorization', `Bearer ${aliceToken}`)
      .send({ text: 'Too deep', parentCommentId: reply.id })
      .expect(
        expectApiError(
          400,
          'Bad Request',
          'Cannot reply to a nested reply; only one level of replies is supported',
        ),
      );

    // Verify post.commentsCount == 2 and hotScore increased
    const postAfterTwo = (
      await request(server).get(`/api/posts/${post.id}`).expect(200)
    ).body as PostResponse;
    expect(postAfterTwo.commentsCount).toBe(2);
    expect(postAfterTwo.hotScore).toBeGreaterThan(post.hotScore);

    const storedComments = await ctx.firebase.firestore
      .collection('posts')
      .doc(post.id)
      .collection('comments')
      .get();
    expect(storedComments.docs.map(doc => doc.id).sort()).toEqual(
      [topComment.id, reply.id].sort(),
    );

    await request(server)
      .delete(`/api/posts/${post.id}/comments/${topComment.id}`)
      .set('Authorization', `Bearer ${bobToken}`)
      .expect(
        expectApiError(
          403,
          'Forbidden',
          'You can only delete your own comments',
        ),
      );

    // 4. Bob cannot edit Alice's comment (403); Alice can edit hers
    await request(server)
      .patch(`/api/posts/${post.id}/comments/${topComment.id}`)
      .set('Authorization', `Bearer ${bobToken}`)
      .send({ text: 'Hijack' })
      .expect(
        expectApiError(403, 'Forbidden', 'You can only edit your own comments'),
      );

    const edited = (
      await request(server)
        .patch(`/api/posts/${post.id}/comments/${topComment.id}`)
        .set('Authorization', `Bearer ${aliceToken}`)
        .send({ text: 'Updated top-level comment' })
        .expect(200)
    ).body as CommentResponse;
    expect(edited.isEdited).toBe(true);
    expect(edited.text).toBe('Updated top-level comment');

    // 5. Alice deletes her top-level comment while Bob's reply exists -> soft-deleted
    await request(server)
      .delete(`/api/posts/${post.id}/comments/${topComment.id}`)
      .set('Authorization', `Bearer ${aliceToken}`)
      .expect(200);

    const listAfterSoftDelete = (
      await request(server).get(`/api/posts/${post.id}/comments`).expect(200)
    ).body as PaginatedCommentsResponse;
    expect(listAfterSoftDelete.items).toHaveLength(1);
    expect(listAfterSoftDelete.items[0].isDeleted).toBe(true);
    expect(listAfterSoftDelete.items[0].text).toBe('[deleted]');
    expect(listAfterSoftDelete.items[0].author).toBeNull();
    expect(listAfterSoftDelete.items[0].repliesCount).toBe(1);

    // Cannot edit or reply to soft-deleted comment (400)
    await request(server)
      .patch(`/api/posts/${post.id}/comments/${topComment.id}`)
      .set('Authorization', `Bearer ${aliceToken}`)
      .send({ text: 'After delete' })
      .expect(
        expectApiError(400, 'Bad Request', 'Cannot edit a deleted comment'),
      );

    await request(server)
      .post(`/api/posts/${post.id}/comments`)
      .set('Authorization', `Bearer ${bobToken}`)
      .send({ text: 'Reply to deleted', parentCommentId: topComment.id })
      .expect(
        expectApiError(400, 'Bad Request', 'Cannot reply to a deleted comment'),
      );

    // Replies list still returns Bob's reply
    const repliesList = (
      await request(server)
        .get(`/api/posts/${post.id}/comments?parentCommentId=${topComment.id}`)
        .expect(200)
    ).body as PaginatedCommentsResponse;
    expect(repliesList.items).toHaveLength(1);
    expect(repliesList.items[0].id).toBe(reply.id);

    // 6. Bob deletes his reply -> reply hard-deleted AND soft-deleted parent cleaned up
    await request(server)
      .delete(`/api/posts/${post.id}/comments/${reply.id}`)
      .set('Authorization', `Bearer ${bobToken}`)
      .expect(200);

    const listAfterCleanup = (
      await request(server).get(`/api/posts/${post.id}/comments`).expect(200)
    ).body as PaginatedCommentsResponse;
    expect(listAfterCleanup.items).toHaveLength(0);

    const postAfterAllDeleted = (
      await request(server).get(`/api/posts/${post.id}`).expect(200)
    ).body as PostResponse;
    expect(postAfterAllDeleted.commentsCount).toBe(0);
  });

  it('maintains exact commentsCount under concurrent Promise.all comment creation', async () => {
    const server = ctx.app.getHttpServer();

    const post = (
      await request(server)
        .post('/api/posts')
        .set('Authorization', `Bearer ${aliceToken}`)
        .send({ title: 'Concurrent Comments', text: 'Stress test' })
        .expect(201)
    ).body as PostResponse;
    createdPostIds.push(post.id);

    const results = await Promise.all([
      request(server)
        .post(`/api/posts/${post.id}/comments`)
        .set('Authorization', `Bearer ${aliceToken}`)
        .send({ text: 'Comment 1' }),
      request(server)
        .post(`/api/posts/${post.id}/comments`)
        .set('Authorization', `Bearer ${bobToken}`)
        .send({ text: 'Comment 2' }),
      request(server)
        .post(`/api/posts/${post.id}/comments`)
        .set('Authorization', `Bearer ${aliceToken}`)
        .send({ text: 'Comment 3' }),
      request(server)
        .post(`/api/posts/${post.id}/comments`)
        .set('Authorization', `Bearer ${bobToken}`)
        .send({ text: 'Comment 4' }),
    ]);

    for (const res of results) {
      expect(res.status).toBe(201);
    }

    const updatedPost = (
      await request(server).get(`/api/posts/${post.id}`).expect(200)
    ).body as PostResponse;
    expect(updatedPost.commentsCount).toBe(4);

    const firstPage = (
      await request(server)
        .get(`/api/posts/${post.id}/comments?limit=1`)
        .expect(200)
    ).body as PaginatedCommentsResponse;
    expect(firstPage.items).toHaveLength(1);
    expect(firstPage.nextCursor).toBeTruthy();
    const secondPage = (
      await request(server)
        .get(`/api/posts/${post.id}/comments`)
        .query({ limit: 1, cursor: firstPage.nextCursor })
        .expect(200)
    ).body as PaginatedCommentsResponse;
    expect(secondPage.items).toHaveLength(1);
    expect(secondPage.items[0].id).not.toBe(firstPage.items[0].id);
  });
});
