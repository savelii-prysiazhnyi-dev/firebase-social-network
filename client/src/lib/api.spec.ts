import { vi } from 'vitest';
import { ApiError, apiFetch } from './api';

describe('apiFetch', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('returns parsed JSON and sends Bearer token when provided', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify({ status: 'ok' }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      }),
    );

    const result = await apiFetch<{ status: string }>('/health', {
      token: 'test-token',
    });

    expect(result).toEqual({ status: 'ok' });
    expect(fetchSpy).toHaveBeenCalledWith(
      '/api/health',
      expect.objectContaining({
        headers: expect.objectContaining({
          Authorization: 'Bearer test-token',
        }) as Record<string, string>,
      }),
    );
  });

  it('throws ApiError on structured error envelope', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(
        JSON.stringify({
          statusCode: 404,
          error: 'Not Found',
          message: 'Post not found',
        }),
        {
          status: 404,
          headers: { 'content-type': 'application/json' },
        },
      ),
    );

    await expect(apiFetch('/posts/missing')).rejects.toThrow(ApiError);
  });
});
