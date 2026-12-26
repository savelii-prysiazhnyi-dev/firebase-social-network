import { type HttpException, NotFoundException } from '@nestjs/common';
import type {
  RepositoryError,
  RepositoryFailure,
} from '../errors/repository-error.js';

const toHttpException = {
  post_missing: () => new NotFoundException('Post not found'),
} satisfies Record<RepositoryFailure, () => HttpException>;

export function mapRepositoryError(error: RepositoryError): HttpException {
  return toHttpException[error.reason]();
}
