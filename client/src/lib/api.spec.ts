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
});
