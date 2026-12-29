import { afterAll, beforeAll, describe, expect, it } from 'vitest';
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
  projectId: string,
): Promise<{ uid: string; idToken: string }> {
  const host = process.env.FIREBASE_AUTH_EMULATOR_HOST;
  if (!host) {
    throw new Error('FIREBASE_AUTH_EMULATOR_HOST is not set');
  }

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

describe('Firebase Security Rules (e2e)', () => {
  let ctx: TestAppContext;
  let verifiedUid: string;
  let verifiedToken: string;
  let unverifiedUid: string;
  let unverifiedToken: string;
  let bucketName: string;
  const uploadedPaths: string[] = [];

  const projectId = process.env.GCLOUD_PROJECT || 'demo-twitter-app';
  const firestoreHost = process.env.FIRESTORE_EMULATOR_HOST;
  const storageHost = process.env.FIREBASE_STORAGE_EMULATOR_HOST;
  const rtdbHost = process.env.FIREBASE_DATABASE_EMULATOR_HOST;

  beforeAll(async () => {
    ctx = await createTestApp();
    bucketName = ctx.firebase.storage.bucket().name;

    const suffix = Date.now().toString(36);
    const password = 'Password123!';

    const verifiedEmail = `rules-verified-${suffix}@example.com`;
    const unverifiedEmail = `rules-unverified-${suffix}@example.com`;

    const verified = await ctx.firebase.auth.createUser({
      email: verifiedEmail,
      password,
      emailVerified: true,
    });
    verifiedUid = verified.uid;
    verifiedToken = await signInWithEmulator(verifiedEmail, password);

    const unverified = await ctx.firebase.auth.createUser({
      email: unverifiedEmail,
      password,
      emailVerified: false,
    });
    unverifiedUid = unverified.uid;
    unverifiedToken = await signInWithEmulator(unverifiedEmail, password);
  });

  afterAll(async () => {
    if (!ctx) return;
    for (const path of uploadedPaths) {
      try {
        await ctx.firebase.storage
          .bucket()
          .file(path)
          .delete({ ignoreNotFound: true });
      } catch {
        // Ignore
      }
    }
    for (const uid of [verifiedUid, unverifiedUid]) {
      try {
        await ctx.firebase.auth.deleteUser(uid);
      } catch {
        // Ignore
      }
    }
    await ctx.app.close();
  });

  it('denies direct client Firestore reads and writes (firestore.rules)', async () => {
    expect(firestoreHost).toBeTruthy();

    const readRes = await fetch(
      `http://${firestoreHost}/v1/projects/${projectId}/databases/(default)/documents/posts`,
      {
        headers: { Authorization: `Bearer ${verifiedToken}` },
      },
    );
    expect(readRes.status).toBe(403);

    const writeRes = await fetch(
      `http://${firestoreHost}/v1/projects/${projectId}/databases/(default)/documents/posts`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${verifiedToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          fields: { title: { stringValue: 'Direct client write' } },
        }),
      },
    );
    expect(writeRes.status).toBe(403);
  });

  it('enforces Storage rules: verified owner create only, MIME/size limits, no client delete', async () => {
    expect(storageHost).toBeTruthy();

    const upload = (
      path: string,
      opts: { token?: string; contentType: string; body: Buffer },
    ) =>
      fetch(
        `http://${storageHost}/v0/b/${encodeURIComponent(bucketName)}/o?name=${encodeURIComponent(path)}`,
        {
          method: 'POST',
          headers: {
            ...(opts.token ? { Authorization: `Firebase ${opts.token}` } : {}),
            'Content-Type': opts.contentType,
          },
          body: new Uint8Array(opts.body),
        },
      );

    const validPath = `posts/${verifiedUid}/post-rules-1234/photo.png`;
    const tinyPng = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

    // 1. Unauthenticated upload denied
    const unauthRes = await upload(validPath, {
      contentType: 'image/png',
      body: tinyPng,
    });
    expect(unauthRes.status).toBe(403);

    // 2. Unverified user upload denied
    const unverifiedRes = await upload(
      `posts/${unverifiedUid}/post-rules-1234/photo.png`,
      {
        token: unverifiedToken,
        contentType: 'image/png',
        body: tinyPng,
      },
    );
    expect(unverifiedRes.status).toBe(403);

    // 3. Cross-user path denied
    const crossUserRes = await upload(
      `posts/${unverifiedUid}/post-rules-1234/photo.png`,
      {
        token: verifiedToken,
        contentType: 'image/png',
        body: tinyPng,
      },
    );
    expect(crossUserRes.status).toBe(403);

    // 4. Non-image MIME type denied
    const badMimeRes = await upload(
      `posts/${verifiedUid}/post-rules-1234/script.svg`,
      {
        token: verifiedToken,
        contentType: 'image/svg+xml',
        body: Buffer.from('<svg></svg>'),
      },
    );
    expect(badMimeRes.status).toBe(403);

    // 5. Invalid short postId denied
    const badPostIdRes = await upload(`posts/${verifiedUid}/bad/photo.png`, {
      token: verifiedToken,
      contentType: 'image/png',
      body: tinyPng,
    });
    expect(badPostIdRes.status).toBe(403);

    // 5b. Invalid filename / non-image extension denied
    const badExtRes = await upload(
      `posts/${verifiedUid}/post-rules-1234/payload.html`,
      {
        token: verifiedToken,
        contentType: 'image/png',
        body: tinyPng,
      },
    );
    expect(badExtRes.status).toBe(403);

    // 5c. Oversized (> 5 MB) upload denied
    const oversizedRes = await upload(
      `posts/${verifiedUid}/post-rules-1234/too-big.png`,
      {
        token: verifiedToken,
        contentType: 'image/png',
        body: Buffer.alloc(5 * 1024 * 1024 + 1, 1),
      },
    );
    expect(oversizedRes.status).toBe(403);

    // 6. Valid verified owner upload succeeds
    const okRes = await upload(validPath, {
      token: verifiedToken,
      contentType: 'image/png',
      body: tinyPng,
    });
    expect(okRes.status).toBe(200);
    uploadedPaths.push(validPath);

    // The token predates the deletion request. Both upload paths must reject it.
    const job = ctx.firebase.firestore
      .collection('accountDeletionJobs')
      .doc(verifiedUid);
    await job.create({ status: 'pending' });
    try {
      for (const path of [
        `avatars/${verifiedUid}/blocked.png`,
        `posts/${verifiedUid}/post-rules-1234/blocked.png`,
      ]) {
        const denied = await upload(path, {
          token: verifiedToken,
          contentType: 'image/png',
          body: tinyPng,
        });
        expect(denied.status).toBe(403);
      }
    } finally {
      await job.delete();
    }

    // 6b. Public bucket listing is denied (allow list: if false)
    const listRes = await fetch(
      `http://${storageHost}/v0/b/${encodeURIComponent(bucketName)}/o?prefix=${encodeURIComponent(`posts/${verifiedUid}/`)}`,
    );
    expect(listRes.status).toBe(403);

    // 7. Client-side delete is denied (Admin SDK handles deletes)
    const deleteRes = await fetch(
      `http://${storageHost}/v0/b/${encodeURIComponent(bucketName)}/o/${encodeURIComponent(validPath)}`,
      {
        method: 'DELETE',
        headers: { Authorization: `Firebase ${verifiedToken}` },
      },
    );
    expect(deleteRes.status).toBe(403);

    // 8. Phone-verified user can upload to own avatar path, but not cross-user
    const digits = String(Date.now()).slice(-7);
    const phoneUser = await signInWithPhoneEmulator(
      `+1651${digits}`,
      projectId,
    );
    try {
      const phoneAvatarPath = `avatars/${phoneUser.uid}/avatar.png`;
      const phoneUploadRes = await upload(phoneAvatarPath, {
        token: phoneUser.idToken,
        contentType: 'image/png',
        body: tinyPng,
      });
      expect(phoneUploadRes.status).toBe(200);
      uploadedPaths.push(phoneAvatarPath);

      const phoneCrossRes = await upload(`avatars/${verifiedUid}/avatar.png`, {
        token: phoneUser.idToken,
        contentType: 'image/png',
        body: tinyPng,
      });
      expect(phoneCrossRes.status).toBe(403);
    } finally {
      try {
        await ctx.firebase.auth.deleteUser(phoneUser.uid);
      } catch {
        // Ignore
      }
    }
  });

  it('enforces Realtime Database rules for status, feed, notifications, and typing', async () => {
    expect(rtdbHost).toBeTruthy();
    const ns = `${projectId}-default-rtdb`;
    const rtdbFetch = (
      path: string,
      opts: { method?: string; token?: string; body?: unknown } = {},
    ) => {
      const authParam = opts.token
        ? `&auth=${encodeURIComponent(opts.token)}`
        : '';
      return fetch(`http://${rtdbHost}/${path}.json?ns=${ns}${authParam}`, {
        method: opts.method ?? 'GET',
        ...(opts.body !== undefined
          ? {
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify(opts.body),
            }
          : {}),
      });
    };

    // 1. status/$uid: owner valid write with server timestamp succeeds; spoofed timestamp, invalid state/extra key, and cross-user denied
    const ownStatusOk = await rtdbFetch(`status/${verifiedUid}`, {
      method: 'PUT',
      token: verifiedToken,
      body: { state: 'online', lastChanged: { '.sv': 'timestamp' } },
    });
    expect(ownStatusOk.status).toBe(200);

    const spoofedTimestampStatus = await rtdbFetch(`status/${verifiedUid}`, {
      method: 'PUT',
      token: verifiedToken,
      body: { state: 'offline', lastChanged: 9e15 },
    });
    expect(spoofedTimestampStatus.status).toBe(401);

    const publicStatusRead = await rtdbFetch(`status/${verifiedUid}`);
    expect(publicStatusRead.status).toBe(200);

    const crossStatusWrite = await rtdbFetch(`status/${unverifiedUid}`, {
      method: 'PUT',
      token: verifiedToken,
      body: { state: 'online', lastChanged: { '.sv': 'timestamp' } },
    });
    expect(crossStatusWrite.status).toBe(401);

    const invalidStatusWrite = await rtdbFetch(`status/${verifiedUid}`, {
      method: 'PUT',
      token: verifiedToken,
      body: {
        state: 'away',
        lastChanged: { '.sv': 'timestamp' },
        extra: true,
      },
    });
    expect(invalidStatusWrite.status).toBe(401);

    // 2. feed: public read succeeds, client write denied
    const feedRead = await rtdbFetch('feed');
    expect(feedRead.status).toBe(200);

    const feedWrite = await rtdbFetch('feed', {
      method: 'PUT',
      token: verifiedToken,
      body: { latestPostAt: Date.now(), latestPostAuthorId: verifiedUid },
    });
    expect(feedWrite.status).toBe(401);

    // 3. notifications/$uid: owner read succeeds, cross-user read & client write denied
    const ownNotifRead = await rtdbFetch(`notifications/${verifiedUid}`, {
      token: verifiedToken,
    });
    expect(ownNotifRead.status).toBe(200);

    const crossNotifRead = await rtdbFetch(`notifications/${unverifiedUid}`, {
      token: verifiedToken,
    });
    expect(crossNotifRead.status).toBe(401);

    const ownNotifWrite = await rtdbFetch(`notifications/${verifiedUid}`, {
      method: 'PUT',
      token: verifiedToken,
      body: { unreadCount: 0, lastEventAt: Date.now() },
    });
    expect(ownNotifWrite.status).toBe(401);

    // 4. typing/$postId/$uid: verified email & phone owners allowed; unverified, spoofed timestamp, short postId, and oversized denied
    const postId = 'post-rtdb-rules-test';
    const verifiedTypingOk = await rtdbFetch(
      `typing/${postId}/${verifiedUid}`,
      {
        method: 'PUT',
        token: verifiedToken,
        body: {
          displayName: 'Verified User',
          updatedAt: { '.sv': 'timestamp' },
        },
      },
    );
    expect(verifiedTypingOk.status).toBe(200);

    const markerPath = `deletingUsers/${verifiedUid}`;
    const marker = ctx.firebase.database?.ref(markerPath);
    if (!marker) throw new Error('RTDB required');
    await marker.set(true);
    try {
      for (const method of ['GET', 'DELETE']) {
        expect(
          (await rtdbFetch(markerPath, { token: verifiedToken, method }))
            .status,
        ).toBe(401);
      }
      const put = { token: verifiedToken, method: 'PUT' };
      expect(
        (
          await rtdbFetch(`status/${verifiedUid}`, {
            ...put,
            body: { state: 'offline', lastChanged: { '.sv': 'timestamp' } },
          })
        ).status,
      ).toBe(401);
      expect(
        (
          await rtdbFetch(`typing/${postId}/${verifiedUid}`, {
            ...put,
            body: {
              displayName: 'Verified User',
              updatedAt: { '.sv': 'timestamp' },
            },
          })
        ).status,
      ).toBe(401);
    } finally {
      await marker.remove();
    }

    const spoofedTypingTimestamp = await rtdbFetch(
      `typing/${postId}/${verifiedUid}`,
      {
        method: 'PUT',
        token: verifiedToken,
        body: { displayName: 'Verified User', updatedAt: Date.now() + 60_000 },
      },
    );
    expect(spoofedTypingTimestamp.status).toBe(401);

    const shortPostIdTypingDenied = await rtdbFetch(
      `typing/bad/${verifiedUid}`,
      {
        method: 'PUT',
        token: verifiedToken,
        body: {
          displayName: 'Verified User',
          updatedAt: { '.sv': 'timestamp' },
        },
      },
    );
    expect(shortPostIdTypingDenied.status).toBe(401);

    const unverifiedTypingDenied = await rtdbFetch(
      `typing/${postId}/${unverifiedUid}`,
      {
        method: 'PUT',
        token: unverifiedToken,
        body: {
          displayName: 'Unverified User',
          updatedAt: { '.sv': 'timestamp' },
        },
      },
    );
    expect(unverifiedTypingDenied.status).toBe(401);

    const oversizedTypingDenied = await rtdbFetch(
      `typing/${postId}/${verifiedUid}`,
      {
        method: 'PUT',
        token: verifiedToken,
        body: {
          displayName: 'x'.repeat(101),
          updatedAt: { '.sv': 'timestamp' },
        },
      },
    );
    expect(oversizedTypingDenied.status).toBe(401);

    const deleteTypingOk = await rtdbFetch(`typing/${postId}/${verifiedUid}`, {
      method: 'DELETE',
      token: verifiedToken,
    });
    expect(deleteTypingOk.status).toBe(200);

    // Clean up status node via Admin SDK
    await ctx.firebase.database?.ref(`status/${verifiedUid}`).remove();
  });
});
