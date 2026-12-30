import express from 'express';
import request from 'supertest';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { proxyDiagnosticsMiddleware } from './proxy-diagnostics.middleware.js';
import { requestIdMiddleware } from './request-id.middleware.js';

function setup() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(requestIdMiddleware, proxyDiagnosticsMiddleware);
  app.use((_req, res) => res.sendStatus(401));
  const log = vi.spyOn(console, 'log').mockImplementation(() => undefined);
  return { app, log };
}

describe('temporary proxy diagnostics', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('correlates hops without logging addresses or changing the response', async () => {
    const { app, log } = setup();
    for (const id of ['proxy-wifi-1', 'proxy-mobile-2']) {
      await request(app)
        .get('/api/users/me?private=hidden')
        .set('X-Request-Id', id)
        .set('X-Forwarded-For', '192.0.2.1, 203.0.113.1')
        .expect('X-Request-Id', id)
        .expect(401);
    }
    expect(log).toHaveBeenCalledTimes(2);
    const raw = String(log.mock.calls[0]?.[0]);
    expect(raw).not.toMatch(/192\.0|203\.0|127\.0|::1|hidden/);
    const event = JSON.parse(raw) as { ip: string; remoteAddress: string };
    expect(event.ip).toMatch(/^[a-f0-9]{24}$/);
    expect(event.remoteAddress).toMatch(/^[a-f0-9]{24}$/);
    expect(event).toEqual({
      event: 'proxy-diagnostics',
      requestId: 'proxy-wifi-1',
      ip: event.ip,
      ips: [event.ip],
      forwardedFor: [expect.not.stringMatching(event.ip), event.ip],
      truncated: false,
      remoteAddress: event.remoteAddress,
    });
    expect(log.mock.calls[1]?.[0]).toContain(event.ip);
  });

  it('ignores normal traffic, credentials and unrelated routes', async () => {
    const { app, log } = setup();
    const client = request(app);
    await client.get('/api/users/me').expect(401);
    await client
      .get('/api/users/me')
      .set('X-Request-Id', 'ordinary')
      .expect(401);
    await client
      .get('/api/users/me')
      .set('X-Request-Id', 'proxy-wifi-1')
      .set('Authorization', 'Bearer private')
      .expect(401);
    await client
      .delete('/api/users/me')
      .set('X-Request-Id', 'proxy-wifi-1')
      .expect(401);
    await client
      .get('/api/posts')
      .set('X-Request-Id', 'proxy-wifi-1')
      .expect(401);
    expect(log).not.toHaveBeenCalled();
  });
});
