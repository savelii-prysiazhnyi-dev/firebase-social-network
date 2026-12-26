export type RepositoryFailure = 'post_missing';

export class RepositoryError extends Error {
  constructor(readonly reason: RepositoryFailure) {
    super(reason);
    this.name = 'RepositoryError';
  }
}
