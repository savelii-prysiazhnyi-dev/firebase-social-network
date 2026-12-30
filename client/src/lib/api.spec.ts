import {
  AxiosError,
  AxiosHeaders,
  type InternalAxiosRequestConfig,
} from 'axios';
import { describe, expect, it, vi } from 'vitest';
import { ApiError, createApiClient, normalizeAxiosError } from './api';

describe('apiClient', () => {
  it('attaches Bearer token from getToken in request interceptor', async () => {
    const getToken = vi.fn().mockResolvedValue('firebase-jwt-token');
    const adapter = vi
      .fn()
      .mockImplementation((config: InternalAxiosRequestConfig) =>
        Promise.resolve({
          data: { status: 'ok' },
          status: 200,
          statusText: 'OK',
          headers: {},
          config,
        }),
      );

    const client = createApiClient({ baseURL: '/api', getToken });
    client.defaults.adapter = adapter;

    const response = await client.get<{ status: string }>('/health');

    expect(response.data).toEqual({ status: 'ok' });
    expect(getToken).toHaveBeenCalledTimes(1);
    const passedConfig = adapter.mock
      .calls[0]?.[0] as InternalAxiosRequestConfig;
    expect(passedConfig.headers.get('Authorization')).toBe(
      'Bearer firebase-jwt-token',
    );
  });

  it('preserves an explicit guest request without attaching the current token', async () => {
    const getToken = vi.fn().mockResolvedValue('signed-in-token');
    const client = createApiClient({ getToken });
    const adapter = vi
      .fn()
      .mockImplementation((config: InternalAxiosRequestConfig) =>
        Promise.resolve({
          data: {},
          status: 200,
          statusText: 'OK',
          headers: {},
          config,
        }),
      );
    client.defaults.adapter = adapter;

    await client.get('/posts', { headers: { Authorization: false } });

    expect(getToken).not.toHaveBeenCalled();
    const config = adapter.mock.calls[0]?.[0] as InternalAxiosRequestConfig;
    expect(config.headers.toJSON()).not.toHaveProperty('Authorization');
  });

  it('normalizes structured NestJS AxiosError responses into ApiError', () => {
    const config = {
      headers: new AxiosHeaders(),
    } as InternalAxiosRequestConfig;

    const axiosErr = new AxiosError(
      'Not Found',
      'ERR_BAD_REQUEST',
      config,
      null,
      {
        status: 404,
        statusText: 'Not Found',
        headers: {},
        config,
        data: {
          statusCode: 404,
          error: 'Not Found',
          message: 'User not found',
          requestId: 'req-123',
        },
      },
    );

    const normalized = normalizeAxiosError(axiosErr);
    expect(normalized).toBeInstanceOf(ApiError);
    expect(normalized.statusCode).toBe(404);
    expect(normalized.message).toBe('User not found');
  });

  it('normalizes array messages from Zod validation errors', () => {
    const err = new ApiError({
      statusCode: 400,
      error: 'Bad Request',
      message: ['firstName is required', 'bio is too long'],
    });

    expect(err.message).toBe('firstName is required, bio is too long');
    expect(err.details).toEqual(['firstName is required', 'bio is too long']);
  });

  it('sets a default request timeout and sanitizes HTML error responses', () => {
    const client = createApiClient({ baseURL: '/api' });
    expect(client.defaults.timeout).toBe(15_000);

    const config = {
      headers: new AxiosHeaders(),
    } as InternalAxiosRequestConfig;

    const htmlErr = new AxiosError(
      'Request failed with status code 502',
      'ERR_BAD_RESPONSE',
      config,
      null,
      {
        status: 502,
        statusText: 'Bad Gateway',
        headers: {},
        config,
        data: '<html><body><h1>502 Bad Gateway</h1></body></html>',
      },
    );

    const normalized = normalizeAxiosError(htmlErr);
    expect(normalized.statusCode).toBe(502);
    expect(normalized.message).toBe('Request failed with status code 502');
  });
});
