import type { Response } from 'supertest';
import { expect } from 'vitest';

export function expectApiError(
  statusCode: number,
  error: string,
  message: string,
) {
  return (response: Response): void => {
    expect(response.status).toBe(statusCode);
    const requestId: unknown = response.headers['x-request-id'];
    expect(requestId).toMatch(/^[a-zA-Z0-9._-]{1,64}$/);
    const body = response.body as { timestamp: string };
    expect(new Date(body.timestamp).toISOString()).toBe(body.timestamp);
    expect(body).toEqual({
      statusCode,
      error,
      message,
      requestId,
      timestamp: body.timestamp,
    });
  };
}
