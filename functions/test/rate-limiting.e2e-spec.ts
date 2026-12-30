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
        .expect('X-RateLimit-Remaining', String(99 - index));
    }
    await client
      .get('/api/users/me')
      .set('X-Forwarded-For', '192.0.2.2, 203.0.113.1')
      .expect(401)
      .expect('X-RateLimit-Remaining', '99');
  });
});
