import type { DecodedIdToken } from 'firebase-admin/auth';
import { vi } from 'vitest';
import { PostsService } from '../src/posts/posts.service.js';
import request from 'supertest';
import { createTestApp, type TestAppContext } from './helpers/test-app.js';

describe('API rate limiting', () => {
  let ctx: TestAppContext;

  beforeAll(async () => {
    ctx = await createTestApp({ enableThrottling: true });
  });

  afterAll(async () => {
    await ctx.app.close();
  });

  it('shares an allowance across rotating Hosting proxies and direct requests', async () => {
    const client = request(ctx.app.getHttpServer());
    const chains = [
      '192.0.2.1, 203.0.113.1',
      '192.0.2.1',
      '192.0.2.1, 203.0.113.2',
      '192.0.2.1',
      '192.0.2.1, 203.0.113.3',
      '192.0.2.1',
      '198.51.100.5, 192.0.2.1, 203.0.113.4',
    ];
    for (const [index, chain] of chains.entries()) {
      await client
        .get('/api/users/me')
        .set('X-Forwarded-For', chain)
        .expect(401)
        .expect('X-RateLimit-Remaining', String(499 - index));
    }
    await client
      .get('/api/users/me')
      .set('X-Forwarded-For', '192.0.2.2, 203.0.113.1')
      .expect(401)
      .expect('X-RateLimit-Remaining', '499');
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  function get(ip: string, path: string, token?: string) {
    const req = request(ctx.app.getHttpServer())
      .get('/api/' + path)
      .set('X-Forwarded-For', ip);
    return token ? req.set('Authorization', 'Bearer ' + token) : req;
  }

  function mockTokens() {
    return vi
      .spyOn(ctx.firebase.auth, 'verifyIdToken')
      .mockImplementation(token => {
        if (token === 'invalid')
          return Promise.reject(new Error('Invalid token'));
        return Promise.resolve({
          uid: token === 'refreshed' ? 'alice' : token,
          email_verified: token !== 'unverified',
        } as DecodedIdToken);
      });
  }

  it('blocks across protected handlers before token verification and recovers after expiry', async () => {
    const verify = mockTokens();
    const ip = '192.0.2.10';
    for (let i = 0; i < 500; i++) {
      await get(ip, i % 2 ? 'users/me' : 'posts/me', 'invalid')
        .expect(401)
        .expect('X-RateLimit-Remaining', String(499 - i));
    }
    const blocked = await get(ip, 'users/me', 'alice')
      .expect(429)
      .expect('X-RateLimit-Limit', '500')
      .expect('Retry-After', /^[1-9]\d*$/);
    expect(blocked.body).toMatchObject({
      statusCode: 429,
      requestId: blocked.headers['x-request-id'],
    });
    expect(verify).toHaveBeenCalledTimes(500);
    await get(ip, 'health').expect(200);
    vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 61_000);
    await get(ip, 'users/me', 'invalid')
      .expect(401)
      .expect('X-RateLimit-Remaining', '499');
  });

  it('uses the verified UID across networks and resource IDs while isolating other users and guests', async () => {
    mockTokens();
    const posts = vi.spyOn(ctx.app.get(PostsService), 'getPostById');
    posts.mockResolvedValue(
      {} as Awaited<ReturnType<PostsService['getPostById']>>,
    );
    const ip = '192.0.2.20';
    for (let i = 0; i < 100; i++) {
      await get(ip, 'posts/post-' + i, 'alice')
        .expect(200)
        .expect('X-RateLimit-Limit', '100')
        .expect('X-RateLimit-Remaining', String(99 - i));
    }
    await get('192.0.2.21', 'posts/other?test=1', 'refreshed')
      .expect(429)
      .expect('Retry-After', /^[1-9]\d*$/)
      .expect('X-RateLimit-Limit', '100')
      .expect('X-RateLimit-Remaining', '0');
    expect(posts).toHaveBeenCalledTimes(100);
    await get(ip, 'posts/other', 'bob')
      .expect(200)
      .expect('X-RateLimit-Remaining', '99');
    await get(ip, 'posts/other')
      .expect(200)
      .expect('X-RateLimit-Remaining', '59');
    await get(ip, 'posts/other', 'invalid')
      .expect(200)
      .expect('X-RateLimit-Remaining', '58');
    await get(ip, 'posts?limit=0', 'alice')
      .expect(400)
      .expect('X-RateLimit-Remaining', '99');
    vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 61_000);
    await get(ip, 'posts/other', 'alice')
      .expect(200)
      .expect('X-RateLimit-Remaining', '99');
  });

  it('keeps guests on the normalized IP and skips the identity stage on auth errors', async () => {
    mockTokens();
    const ip = '2001:db8:1::1';
    await get(ip, 'users/me', 'unverified')
      .expect(403)
      .expect('X-RateLimit-Limit', '500');
    for (let i = 0; i < 60; i++) {
      await get(ip, 'posts?limit=0')
        .expect(400)
        .expect('X-RateLimit-Limit', '60');
    }
    await get('2001:db8:1::2', 'posts?limit=0', 'invalid')
      .expect(429)
      .expect('X-RateLimit-Limit', '60');
    await get('2001:db8:2::1', 'posts?limit=0')
      .expect(400)
      .expect('X-RateLimit-Remaining', '59');
    await get(ip, 'posts?limit=0', 'bob')
      .expect(400)
      .expect('X-RateLimit-Remaining', '99');
  });

  it('exempts health and limits readiness by IP before optional auth', async () => {
    const verify = mockTokens();
    const ip = '192.0.2.30';
    const health = await get(ip, 'health').expect(200);
    expect(health.headers['x-ratelimit-limit']).toBeUndefined();
    for (let i = 0; i < 30; i++) {
      await get(ip, 'ready', i % 2 ? 'alice' : undefined)
        .expect(200)
        .expect('X-RateLimit-Limit', '30')
        .expect('X-RateLimit-Remaining', String(29 - i));
    }
    await get(ip, 'ready', 'bob')
      .expect(429)
      .expect('Retry-After', /^[1-9]\d*$/)
      .expect('X-RateLimit-Limit', '30');
    expect(verify).toHaveBeenCalledTimes(15);
    await get(ip, 'users/me')
      .expect(401)
      .expect('X-RateLimit-Remaining', '468');
  });
});
