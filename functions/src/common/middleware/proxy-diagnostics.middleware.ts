import type { NextFunction, Response } from 'express';
import { createHmac, randomBytes } from 'node:crypto';
import type { RequestWithId } from './request-id.middleware.js';

// Temporary Hosting investigation. Compare fingerprints only within one process.
const key = randomBytes(32);
const probeId = /^proxy-(wifi|mobile)-[1-9]$/;
const maxHops = 16;

function fingerprint(address: string | undefined): string | null {
  return address
    ? createHmac('sha256', key).update(address).digest('hex').slice(0, 24)
    : null;
}

export function proxyDiagnosticsMiddleware(
  req: RequestWithId,
  _res: Response,
  next: NextFunction,
): void {
  if (
    req.method === 'GET' &&
    req.path === '/api/users/me' &&
    !req.headers.authorization &&
    req.id &&
    probeId.test(req.id)
  ) {
    const hops = req.get('x-forwarded-for')?.split(',') ?? [];
    console.log(
      JSON.stringify({
        event: 'proxy-diagnostics',
        requestId: req.id,
        ip: fingerprint(req.ip),
        ips: req.ips.slice(-maxHops).map(fingerprint),
        forwardedFor: hops.slice(-maxHops).map(hop => fingerprint(hop.trim())),
        truncated: hops.length > maxHops,
        remoteAddress: fingerprint(req.socket.remoteAddress),
      }),
    );
  }
  next();
}
