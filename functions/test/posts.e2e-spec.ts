import { backfillTokens } from '../src/scripts/search-token-pages.js';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type {
  PaginatedPostsResponse,
  PostResponse,
} from '../src/posts/dto/post.schemas.js';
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

describe('Posts endpoints (e2e)', () => {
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

    const aliceEmail = `posts-alice-${suffix}@example.com`;
    const bobEmail = `posts-bob-${suffix}@example.com`;

    const alice = await ctx.firebase.auth.createUser({
      email: aliceEmail,
      password,
      emailVerified: true,
      displayName: 'Alice Author',
    });
    aliceUid = alice.uid;
    aliceToken = await signInWithEmulator(aliceEmail, password);

    const bob = await ctx.firebase.auth.createUser({
      email: bobEmail,
      password,
      emailVerified: true,
      displayName: 'Bob Reader',
    });
    bobUid = bob.uid;
    bobToken = await signInWithEmulator(bobEmail, password);

    // Sync user profiles so author hydration returns real Firestore profiles
    const server = ctx.app.getHttpServer();
    await request(server)
      .post('/api/users/sync')
      .set('Authorization', `Bearer ${aliceToken}`)
      .send({ firstName: 'Alice', lastName: 'Author' })
      .expect(200);
    await request(server)
      .post('/api/users/sync')
      .set('Authorization', `Bearer ${bobToken}`)
      .send({ firstName: 'Bob', lastName: 'Reader' })
      .expect(200);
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
        // Already deleted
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

  it('rejects unauthenticated POST /api/posts and GET /api/posts/me with 401', async () => {
    const server = ctx.app.getHttpServer();
    await request(server)
      .post('/api/posts')
      .send({ title: 'Anon', text: 'Nope' })
      .expect(401);
    await request(server).get('/api/posts/me').expect(401);
  });

  it('creates posts, hydrates authors, supports pagination, and enforces ownership', async () => {
    const server = ctx.app.getHttpServer();
    const customId = `post-${Date.now().toString(36)}-a`;
    const photoPath = `posts/${aliceUid}/${customId}/photo1.png`;

    // Upload a dummy photo to Storage Emulator so we can verify cleanup on edit & delete
    const bucket = ctx.firebase.storage.bucket();
    await bucket
      .file(photoPath)
      .save(Buffer.from('fake-png-1'), { contentType: 'image/png' });

    const createRes = await request(server)
      .post('/api/posts')
      .set('Authorization', `Bearer ${aliceToken}`)
      .send({
        id: customId,
        title: 'First Post',
        text: 'Hello from Alice',
        photoURL: `http://127.0.0.1:9199/v0/b/${bucket.name}/o/${encodeURIComponent(photoPath)}`,
        photoStoragePath: photoPath,
      })
      .expect(201);

    const post1 = createRes.body as PostResponse;
    createdPostIds.push(post1.id);
    expect(post1.id).toBe(customId);
    expect(post1.author.uid).toBe(aliceUid);
    expect(post1.author.displayName).toBe('Alice Author');
    expect(post1.myReaction).toBeNull();

    // Duplicate ID should return 409 Conflict
    await request(server)
      .post('/api/posts')
      .set('Authorization', `Bearer ${aliceToken}`)
      .send({
        id: customId,
        title: 'Duplicate',
        text: 'Should fail',
      })
      .expect(409);

    // Create a second post for pagination testing
    const createRes2 = await request(server)
      .post('/api/posts')
      .set('Authorization', `Bearer ${aliceToken}`)
      .send({
        title: 'Second Post',
        text: 'Another post from Alice',
      })
      .expect(201);

    const post2 = createRes2.body as PostResponse;
    createdPostIds.push(post2.id);

    // Public feed with limit=1 and cursor pagination
    const page1Res = await request(server)
      .get('/api/posts?sort=latest&limit=1')
      .expect(200);
    const page1 = page1Res.body as PaginatedPostsResponse;
    expect(page1.items).toHaveLength(1);
    expect(page1.nextCursor).toBeTruthy();

    const page2Res = await request(server)
      .get(
        `/api/posts?sort=latest&limit=1&cursor=${encodeURIComponent(page1.nextCursor ?? '')}`,
      )
      .expect(200);
    const page2 = page2Res.body as PaginatedPostsResponse;
    expect(page2.items).toHaveLength(1);
    expect(page2.items[0].id).not.toBe(page1.items[0].id);

    for (const path of [
      '/api/posts?cursor=e30',
      `/api/users/${aliceUid}/posts?cursor=e30`,
      `/api/posts?sort=hot&cursor=${encodeURIComponent(page1.nextCursor ?? '')}`,
    ]) {
      await request(server)
        .get(path)
        .expect(
          expectApiError(400, 'Bad Request', 'Invalid pagination cursor'),
        );
    }

    const authorPage1 = (
      await request(server)
        .get(`/api/users/${aliceUid}/posts?limit=1`)
        .expect(200)
    ).body as PaginatedPostsResponse;
    expect(authorPage1.nextCursor).toBeTruthy();
    const authorPage2 = (
      await request(server)
        .get(`/api/users/${aliceUid}/posts`)
        .query({ limit: 1, cursor: authorPage1.nextCursor })
        .expect(200)
    ).body as PaginatedPostsResponse;
    expect(authorPage2.items).toHaveLength(1);
    expect(authorPage2.items[0].id).not.toBe(authorPage1.items[0].id);

    // GET /api/posts/me (static route before :id)
    const myPostsRes = await request(server)
      .get('/api/posts/me')
      .set('Authorization', `Bearer ${aliceToken}`)
      .expect(200);
    const myPosts = myPostsRes.body as PaginatedPostsResponse;
    expect(myPosts.items.map(p => p.id)).toContain(post1.id);
    expect(myPosts.items.map(p => p.id)).toContain(post2.id);

    // GET /api/users/:uid/posts (public)
    const userPostsRes = await request(server)
      .get(`/api/users/${aliceUid}/posts`)
      .expect(200);
    const userPosts = userPostsRes.body as PaginatedPostsResponse;
    expect(userPosts.items.length).toBeGreaterThanOrEqual(2);

    // GET /api/posts/:id (public)
    const detailRes = await request(server)
      .get(`/api/posts/${post1.id}`)
      .expect(200);
    expect((detailRes.body as PostResponse).title).toBe('First Post');

    // Bob cannot edit or delete Alice's post (403)
    await request(server)
      .patch(`/api/posts/${post1.id}`)
      .set('Authorization', `Bearer ${bobToken}`)
      .send({ title: 'Hijacked' })
      .expect(403);

    await request(server)
      .delete(`/api/posts/${post1.id}`)
      .set('Authorization', `Bearer ${bobToken}`)
      .expect(403);

    // Alice replaces photo on post1 -> old Storage object is deleted
    const photoPath2 = `posts/${aliceUid}/${customId}/photo2.png`;
    await bucket
      .file(photoPath2)
      .save(Buffer.from('fake-png-2'), { contentType: 'image/png' });

    const editRes = await request(server)
      .patch(`/api/posts/${post1.id}`)
      .set('Authorization', `Bearer ${aliceToken}`)
      .send({
        title: 'First Post (Edited)',
        photoURL: `http://127.0.0.1:9199/v0/b/${bucket.name}/o/${encodeURIComponent(photoPath2)}`,
        photoStoragePath: photoPath2,
      })
      .expect(200);

    expect((editRes.body as PostResponse).title).toBe('First Post (Edited)');
    const [oldExists] = await bucket.file(photoPath).exists();
    expect(oldExists).toBe(false);

    // Alice deletes post1 -> Firestore doc and photoPath2 are removed
    await request(server)
      .delete(`/api/posts/${post1.id}`)
      .set('Authorization', `Bearer ${aliceToken}`)
      .expect(204);

    await request(server).get(`/api/posts/${post1.id}`).expect(404);
    const [newExists] = await bucket.file(photoPath2).exists();
    expect(newExists).toBe(false);
  });

  it('rejects cross-user photoStoragePath with 400', async () => {
    const server = ctx.app.getHttpServer();
    await request(server)
      .post('/api/posts')
      .set('Authorization', `Bearer ${aliceToken}`)
      .send({
        id: `post-${Date.now().toString(36)}-bad`,
        title: 'Bad Storage Path',
        text: 'Trying to reference Bob storage path',
        photoURL: 'https://example.com/evil.png',
        photoStoragePath: `posts/${bobUid}/post-bad/evil.png`,
      })
      .expect(400);
  });

  it('scans sparse matches with a bounded cursor and handles ties in both orders', async () => {
    const db = ctx.firebase.firestore;
    const token = 'candidate' + Date.now().toString(36);
    const refs = Array.from({ length: 105 }, (_, i) =>
      db
        .collection('posts')
        .doc(token + '-' + String(105 - i).padStart(3, '0')),
    );
    const batch = db.batch();
    refs.forEach((ref, i) =>
      batch.set(ref, {
        title: token,
        text: i >= 100 ? 'rules' : 'app',
        searchTokens: [token],
        authorId: aliceUid,
        createdAt: new Date(1700000000000),
        hotScore: 42,
      }),
    );
    await batch.commit();
    try {
      for (const sort of ['hot', 'latest']) {
        const page = async (cursor?: string) =>
          (
            await request(ctx.app.getHttpServer())
              .get('/api/posts')
              .query({ q: token + ' rules', sort, limit: 2, cursor })
              .expect(200)
          ).body as PaginatedPostsResponse;
        const first = await page();
        expect(first.items).toEqual([]);
        expect(first.nextCursor).toBeTruthy();
        const second = await page(first.nextCursor!);
        const third = await page(second.nextCursor!);
        const fourth = await page(third.nextCursor!);
        expect(
          [...second.items, ...third.items, ...fourth.items].map(p => p.id),
        ).toEqual(refs.slice(100).map(r => r.id));
        expect(fourth.nextCursor).toBeNull();
      }
    } finally {
      const cleanup = db.batch();
      refs.forEach(ref => cleanup.delete(ref));
      await cleanup.commit();
    }
  });
  it('orders search fallback by score or date and rejects invalid sorts and incompatible pages', async () => {
    const db = ctx.firebase.firestore;
    const token = 'rank' + Date.now().toString(36);
    const refs = [db.collection('posts').doc(), db.collection('posts').doc()];
    try {
      await Promise.all(
        refs.map((ref, i) =>
          ref.set({
            authorId: aliceUid,
            title: token,
            text: 'test',
            searchTokens: [token],
            hotScore: 100 - i,
            createdAt: new Date(1700000000000 + i),
          }),
        ),
      );
      const search = (searchSort: string, cursor?: string) =>
        request(ctx.app.getHttpServer())
          .get('/api/posts')
          .query({ q: token, searchSort, cursor, limit: 1 });
      await search('invalid').expect(400);
      for (const sort of ['relevant', 'hot', 'latest']) {
        const first = (await search(sort).expect(200))
          .body as PaginatedPostsResponse;
        expect(first.items[0].id).toBe(refs[sort === 'latest' ? 1 : 0].id);
        expect(first.nextCursor).toBeTruthy();
        await search(
          sort === 'latest' ? 'hot' : 'latest',
          first.nextCursor!,
        ).expect(400);
      }
    } finally {
      await Promise.all(refs.map(ref => ref.delete()));
    }
  });
  it('dry runs and resumes Unicode token repair without editing content', async () => {
    const db = ctx.firebase.firestore;
    const ref = db.collection('posts').doc('zzzzzzunicode' + Date.now());
    const original = {
      title: 'Київ',
      text: 'Firebase',
      searchTokens: ['firebase'],
      createdAt: new Date(),
      authorId: aliceUid,
      hotScore: 12,
    };
    await ref.set(original);
    try {
      const after = 'zzzzzzunicod';
      expect((await backfillTokens(db, false, after)).changed).toBe(1);
      expect((await ref.get()).get('searchTokens')).toEqual(['firebase']);
      expect((await backfillTokens(db, true, after)).changed).toBe(1);
      expect((await backfillTokens(db, true, after)).changed).toBe(0);
      expect((await ref.get()).data()).toMatchObject({
        title: 'Київ',
        hotScore: 12,
      });
      const res = await request(ctx.app.getHttpServer())
        .get('/api/posts')
        .query({ q: 'КИЇ firebase' })
        .expect(200);
      expect(
        (res.body as PaginatedPostsResponse).items.map(p => p.id),
      ).toContain(ref.id);
    } finally {
      await ref.delete();
    }
  });
  it('searches posts by prefix and multi-word queries and re-indexes on edit', async () => {
    const server = ctx.app.getHttpServer();
    const token = `nebula${Date.now().toString(36)}`;

    const created = (
      await request(server)
        .post('/api/posts')
        .set('Authorization', `Bearer ${aliceToken}`)
        .send({
          title: `Exploring ${token} architecture`,
          text: 'Deep dive into quantum telemetry pipelines',
        })
        .expect(201)
    ).body as PostResponse;
    createdPostIds.push(created.id);

    // Prefix + case-insensitive match
    const prefixRes = (
      await request(server)
        .get(
          `/api/posts?q=${encodeURIComponent(token.slice(0, 7).toUpperCase())}`,
        )
        .expect(200)
    ).body as PaginatedPostsResponse;
    expect(prefixRes.items.map(p => p.id)).toContain(created.id);

    // Multi-word match (both terms present)
    const multiRes = (
      await request(server)
        .get(`/api/posts?q=${encodeURIComponent(`${token} telemetry`)}`)
        .expect(200)
    ).body as PaginatedPostsResponse;
    expect(multiRes.items.map(p => p.id)).toContain(created.id);

    // Multi-word mismatch (second term absent)
    const mismatchRes = (
      await request(server)
        .get(`/api/posts?q=${encodeURIComponent(`${token} nonmatchingterm`)}`)
        .expect(200)
    ).body as PaginatedPostsResponse;
    expect(mismatchRes.items.map(p => p.id)).not.toContain(created.id);

    // Edit title -> re-indexed with new term
    const updatedToken = `quasar${Date.now().toString(36)}`;
    await request(server)
      .patch(`/api/posts/${created.id}`)
      .set('Authorization', `Bearer ${aliceToken}`)
      .send({ title: `Switched to ${updatedToken}` })
      .expect(200);

    const afterEditRes = (
      await request(server)
        .get(`/api/posts?q=${encodeURIComponent(updatedToken)}`)
        .expect(200)
    ).body as PaginatedPostsResponse;
    expect(afterEditRes.items.map(p => p.id)).toContain(created.id);
  });
});
