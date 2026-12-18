import request from 'supertest';
import { createTestApp, type TestAppContext } from './helpers/test-app.js';

interface ErrorBody {
  statusCode: number;
  error: string;
  message: string | string[];
  requestId: string | null;
  timestamp: string;
}

describe('Health endpoints (e2e)', () => {
  let ctx: TestAppContext;

  beforeAll(async () => {
    ctx = await createTestApp();
  });

  afterAll(async () => {
    await ctx.app.close();
  });

  it('GET /api/health returns 200 and X-Request-Id header', async () => {
    const res = await request(ctx.app.getHttpServer())
      .get('/api/health')
      .expect(200);

    expect(res.body).toEqual({ status: 'ok' });
    expect(res.headers['x-request-id']).toBeTruthy();
  });

  it('GET /api/ready verifies Firestore Emulator connectivity', async () => {
    const res = await request(ctx.app.getHttpServer())
      .get('/api/ready')
      .expect(200);

    expect(res.body).toEqual({ status: 'ok', firestore: 'up' });
  });

  it('GET /api/non-existent returns standardized 404 error envelope', async () => {
    const res = await request(ctx.app.getHttpServer())
      .get('/api/non-existent')
      .expect(404);

    const body = res.body as ErrorBody;
    expect(body).toMatchObject({
      statusCode: 404,
      error: 'Not Found',
    });
    expect(body.requestId).toBeTruthy();
    expect(body.timestamp).toBeTruthy();
  });
});
