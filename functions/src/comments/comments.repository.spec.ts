import { Timestamp } from 'firebase-admin/firestore';
import { describe, expect, it, vi } from 'vitest';
import type { FirebaseAdminService } from '../firebase/firebase-admin.service.js';
import { CommentsRepository } from './comments.repository.js';

const edit = {
  postId: 'post-1',
  commentId: 'comment-1',
  authorId: 'alice',
  text: 'Edited text',
};

function transactionReading(comment?: { isDeleted: boolean; text: string }) {
  return {
    get: vi.fn().mockResolvedValue({
      id: edit.commentId,
      exists: comment !== undefined,
      data: () => comment && { authorId: edit.authorId, ...comment },
    }),
    update: vi.fn(),
  };
}

function createRepository() {
  const commentRef = { id: edit.commentId };
  const runTransaction =
    vi.fn<
      (
        update: (tx: ReturnType<typeof transactionReading>) => Promise<unknown>,
      ) => Promise<unknown>
    >();
  const firestore = {
    collection: () => ({
      doc: () => ({
        collection: () => ({ doc: () => commentRef }),
      }),
    }),
    runTransaction,
  };
  const repository = new CommentsRepository({
    firestore,
  } as unknown as FirebaseAdminService);
  return { repository, runTransaction, commentRef };
}

describe('CommentsRepository.updateOwned', () => {
  it('writes the edit in the transaction and returns the committed values', async () => {
    const { repository, runTransaction, commentRef } = createRepository();
    const tx = transactionReading({ isDeleted: false, text: 'Original text' });
    runTransaction.mockImplementationOnce(update => update(tx));

    const updated = await repository.updateOwned(edit);

    expect(tx.get).toHaveBeenCalledExactlyOnceWith(commentRef);
    expect(tx.update).toHaveBeenCalledExactlyOnceWith(commentRef, {
      text: edit.text,
      isEdited: true,
      updatedAt: Timestamp.fromDate(new Date(updated.updatedAt)),
    });
    expect(updated).toMatchObject({ text: edit.text, isEdited: true });
  });

  it.each([
    {
      deletion: 'soft',
      comment: { isDeleted: true, text: '[deleted]' },
      reason: 'edit_deleted_comment',
    },
    { deletion: 'hard', comment: undefined, reason: 'comment_missing' },
  ])(
    'rejects a stale edit after a concurrent $deletion delete',
    async ({ comment, reason }) => {
      const { repository, runTransaction, commentRef } = createRepository();
      const firstAttempt = transactionReading({
        isDeleted: false,
        text: 'Original text',
      });
      const retry = transactionReading(comment);
      runTransaction.mockImplementationOnce(async update => {
        // The first attempt queues a write. Simulate Firestore retrying it after
        // a concurrent delete changes the snapshot before that write can commit.
        await update(firstAttempt);
        return update(retry);
      });

      await expect(repository.updateOwned(edit)).rejects.toMatchObject({
        name: 'RepositoryError',
        reason,
      });
      expect(firstAttempt.update).toHaveBeenCalledTimes(1);
      expect(retry.get).toHaveBeenCalledExactlyOnceWith(commentRef);
      expect(retry.update).not.toHaveBeenCalled();
    },
  );
});
