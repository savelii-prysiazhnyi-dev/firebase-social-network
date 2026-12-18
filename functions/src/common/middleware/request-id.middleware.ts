import type { NextFunction, Request, Response } from 'express';
import * as crypto from 'node:crypto';

export type RequestWithId = Request & { id?: string };

export function requestIdMiddleware(
  req: RequestWithId,
  res: Response,
  next: NextFunction,
): void {
  const header = req.headers['x-request-id'];
  const id =
    typeof header === 'string' && header.length > 0 && header.length <= 128
      ? header
      : crypto.randomUUID();
  req.id = id;
  res.setHeader('X-Request-Id', id);
  next();
}
