export type RepositoryFailure =
  | 'post_missing'
  | 'parent_comment_missing'
  | 'comment_missing'
  | 'reply_too_deep'
  | 'reply_to_deleted_comment'
  | 'comment_edit_denied'
  | 'edit_deleted_comment'
  | 'comment_delete_denied'
  | 'invalid_cursor';

export class RepositoryError extends Error {
  constructor(readonly reason: RepositoryFailure) {
    super(reason);
    this.name = 'RepositoryError';
  }
}
