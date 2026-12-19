import type { NextFunction, Request, Response } from 'express';
import * as crypto from 'node:crypto';

export type RequestWithId = Request & { id?: string };

const REQUEST_ID_REGEX = /^[a-zA-Z0-9._-]{1,64}$/;

export function requestIdMiddleware(
  req: RequestWithId,
  res: Response,
  next: NextFunction,
): void {
  const header = req.headers['x-request-id'];
  const id =
    typeof header === 'string' && REQUEST_ID_REGEX.test(header)
      ? header
      : crypto.randomUUID();
  req.id = id;
  res.setHeader('X-Request-Id', id);
  next();
}
