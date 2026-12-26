import {
  type ArgumentsHost,
  Catch,
  type ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import type { Response } from 'express';
import { RepositoryError } from '../errors/repository-error.js';
import type { RequestWithId } from '../middleware/request-id.middleware.js';
import { mapFirebaseError } from './firestore-exception.filter.js';
import { mapRepositoryError } from './repository-error.mapper.js';

@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger(AllExceptionsFilter.name);

  catch(caught: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const request = ctx.getRequest<RequestWithId>();
    const response = ctx.getResponse<Response>();

    if (response.headersSent) {
      return;
    }

    const requestId =
      request.id ?? response.getHeader('X-Request-Id')?.toString() ?? null;

    let statusCode: number = HttpStatus.INTERNAL_SERVER_ERROR;
    let error = 'Internal Server Error';
    let message: string | string[] = 'Internal server error';

    const exception =
      caught instanceof RepositoryError ? mapRepositoryError(caught) : caught;

    if (exception instanceof HttpException) {
      statusCode = exception.getStatus();
      const body = exception.getResponse();

      if (statusCode >= 500) {
        error = HttpStatus[statusCode] ?? 'Internal Server Error';
        message = 'Internal server error';
      } else if (typeof body === 'string') {
        message = body;
        error = HttpStatus[statusCode] ?? 'Error';
      } else if (typeof body === 'object' && body !== null) {
        const record = body as Record<string, unknown>;
        error =
          typeof record.error === 'string'
            ? record.error
            : (HttpStatus[statusCode] ?? 'Error');
        if (
          typeof record.message === 'string' ||
          Array.isArray(record.message)
        ) {
          message = record.message as string | string[];
        }
      }
    } else {
      const firebaseMapped = mapFirebaseError(exception);
      if (firebaseMapped) {
        statusCode = firebaseMapped.status;
        error = firebaseMapped.error;
        message = firebaseMapped.message;
      } else {
        this.logger.error(
          {
            msg: 'Unhandled exception',
            requestId,
            error:
              exception instanceof Error
                ? exception.message
                : String(exception),
          },
          exception instanceof Error ? exception.stack : undefined,
        );
      }
    }

    response.status(statusCode).json({
      statusCode,
      error,
      message,
      requestId,
      timestamp: new Date().toISOString(),
    });
  }
}
