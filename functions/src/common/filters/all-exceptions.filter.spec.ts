import {
  type ArgumentsHost,
  BadRequestException,
  Logger,
} from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import {
  RepositoryError,
  type RepositoryFailure,
} from '../errors/repository-error.js';
import { AllExceptionsFilter } from './all-exceptions.filter.js';

function expectResponse(
  exception: unknown,
  statusCode: number,
  error: string,
  message: string,
): void {
  const requestId = 'request-123';
  const request = { id: requestId };
  const json = vi.fn<(body: unknown) => void>();
  const response = { headersSent: false, status: vi.fn(() => ({ json })) };
  const host = {
    switchToHttp: () => ({
      getRequest: () => request,
      getResponse: () => response,
    }),
  } as unknown as ArgumentsHost;

  new AllExceptionsFilter().catch(exception, host);

  expect(response.status).toHaveBeenCalledExactlyOnceWith(statusCode);
  expect(json).toHaveBeenCalledTimes(1);
  const body = json.mock.calls[0][0] as { timestamp: string };
  expect(new Date(body.timestamp).toISOString()).toBe(body.timestamp);
  expect(body).toEqual({
    statusCode,
    error,
    message,
    requestId,
    timestamp: body.timestamp,
  });
}

describe('AllExceptionsFilter', () => {
  it.each<[RepositoryFailure, number, string, string]>([
    ['post_missing', 404, 'Not Found', 'Post not found'],
    ['parent_comment_missing', 404, 'Not Found', 'Parent comment not found'],
    ['comment_missing', 404, 'Not Found', 'Comment not found'],
    [
      'reply_too_deep',
      400,
      'Bad Request',
      'Cannot reply to a nested reply; only one level of replies is supported',
    ],
    [
      'reply_to_deleted_comment',
      400,
      'Bad Request',
      'Cannot reply to a deleted comment',
    ],
    [
      'comment_edit_denied',
      403,
      'Forbidden',
      'You can only edit your own comments',
    ],
    [
      'edit_deleted_comment',
      400,
      'Bad Request',
      'Cannot edit a deleted comment',
    ],
    [
      'comment_delete_denied',
      403,
      'Forbidden',
      'You can only delete your own comments',
    ],
    ['invalid_cursor', 400, 'Bad Request', 'Invalid pagination cursor'],
  ])(
    'maps %s to the existing HTTP response',
    (reason, status, error, message) => {
      expectResponse(new RepositoryError(reason), status, error, message);
    },
  );

  it('preserves existing NestJS HTTP exceptions', () => {
    expectResponse(
      new BadRequestException('Invalid input'),
      400,
      'Bad Request',
      'Invalid input',
    );
  });

  it('continues to map Firebase errors', () => {
    expectResponse({ code: 5 }, 404, 'Not Found', 'Resource not found');
  });

  it('logs and sanitizes unexpected errors', () => {
    const log = vi
      .spyOn(Logger.prototype, 'error')
      .mockImplementation(() => {});
    try {
      const exception = new Error('Private implementation detail');
      expectResponse(
        exception,
        500,
        'Internal Server Error',
        'Internal server error',
      );
      expect(log).toHaveBeenCalledWith(
        {
          msg: 'Unhandled exception',
          requestId: 'request-123',
          error: exception.message,
        },
        exception.stack,
      );
    } finally {
      log.mockRestore();
    }
  });
});
