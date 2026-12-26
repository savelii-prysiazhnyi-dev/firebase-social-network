import {
  BadRequestException,
  ForbiddenException,
  type HttpException,
  NotFoundException,
} from '@nestjs/common';
import type {
  RepositoryError,
  RepositoryFailure,
} from '../errors/repository-error.js';

const toHttpException = {
  post_missing: () => new NotFoundException('Post not found'),
  parent_comment_missing: () =>
    new NotFoundException('Parent comment not found'),
  comment_missing: () => new NotFoundException('Comment not found'),
  reply_too_deep: () =>
    new BadRequestException(
      'Cannot reply to a nested reply; only one level of replies is supported',
    ),
  reply_to_deleted_comment: () =>
    new BadRequestException('Cannot reply to a deleted comment'),
  comment_edit_denied: () =>
    new ForbiddenException('You can only edit your own comments'),
  edit_deleted_comment: () =>
    new BadRequestException('Cannot edit a deleted comment'),
  comment_delete_denied: () =>
    new ForbiddenException('You can only delete your own comments'),
  invalid_cursor: () => new BadRequestException('Invalid pagination cursor'),
} satisfies Record<RepositoryFailure, () => HttpException>;

export function mapRepositoryError(error: RepositoryError): HttpException {
  return toHttpException[error.reason]();
}
