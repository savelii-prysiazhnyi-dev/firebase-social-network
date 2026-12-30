import { zodResolver } from '@hookform/resolvers/zod';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { Link } from 'react-router-dom';
import { Alert } from '../../../components/ui/Alert';
import { Avatar } from '../../../components/ui/Avatar';
import { Button } from '../../../components/ui/Button';
import { Modal } from '../../../components/ui/Modal';
import { Spinner } from '../../../components/ui/Spinner';
import { ApiError } from '../../../lib/api';
import { useAuth } from '../../auth/hooks';
import { formatRelativeTime } from '../../posts/lib/format-relative-time';
import {
  useCommentReplies,
  useDeleteComment,
  useUpdateComment,
} from '../hooks';
import { type CommentFormValues, commentFormSchema } from '../schemas';
import type { Comment } from '../types';
import { CommentComposer } from './CommentComposer';

interface CommentItemProps {
  comment: Comment;
  postId: string;
  isReply?: boolean;
}

export function CommentItem({
  comment,
  postId,
  isReply = false,
}: CommentItemProps) {
  const { firebaseUser, requireVerifiedAuth } = useAuth();
  const updateComment = useUpdateComment(postId);
  const deleteComment = useDeleteComment(postId);

  const [editing, setEditing] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [replyOpen, setReplyOpen] = useState(false);
  const [repliesExpanded, setRepliesExpanded] = useState(false);

  const editForm = useForm<CommentFormValues>({
    resolver: zodResolver(commentFormSchema),
    defaultValues: { text: comment.text },
  });

  const repliesQuery = useCommentReplies(
    postId,
    comment.id,
    !isReply && repliesExpanded,
  );
  const replies = repliesQuery.data?.pages.flatMap(page => page.items) ?? [];

  const isOwner =
    !comment.isDeleted && Boolean(firebaseUser?.uid === comment.authorId);

  const handleStartEdit = () => {
    setEditError(null);
    editForm.reset({ text: comment.text });
    setEditing(true);
  };

  const handleSaveEdit = async (values: CommentFormValues) => {
    if (!firebaseUser || !requireVerifiedAuth()) return;
    setEditError(null);
    try {
      await updateComment.mutateAsync({
        viewerUid: firebaseUser.uid,
        commentId: comment.id,
        input: { text: values.text },
      });
      setEditing(false);
    } catch (err) {
      setEditError(
        err instanceof ApiError
          ? err.message
          : 'Could not update comment. Please try again.',
      );
    }
  };

  const handleConfirmDelete = async () => {
    if (!firebaseUser || !requireVerifiedAuth()) return;
    setDeleteError(null);
    try {
      await deleteComment.mutateAsync({
        input: comment.id,
        viewerUid: firebaseUser.uid,
      });
      setDeleteOpen(false);
    } catch (err) {
      setDeleteError(
        err instanceof ApiError
          ? err.message
          : 'Could not delete comment. Please try again.',
      );
    }
  };

  return (
    <div
      className={
        isReply ? 'border-l border-border-subtle pl-3.5' : 'py-3.5 first:pt-0'
      }
    >
      <div className="flex items-start gap-2.5">
        {comment.isDeleted || !comment.author ? (
          <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-bg-elevated text-xs font-medium text-text-muted">
            ?
          </div>
        ) : (
          <Link to={`/users/${comment.author.uid}`} className="mt-0.5 shrink-0">
            <Avatar
              src={comment.author.photoURL}
              name={comment.author.displayName}
              size="sm"
            />
          </Link>
        )}

        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
            {comment.isDeleted || !comment.author ? (
              <span className="font-medium text-text-muted">Deleted</span>
            ) : (
              <Link
                to={`/users/${comment.author.uid}`}
                className="font-medium text-text-primary hover:underline"
              >
                {comment.author.displayName}
              </Link>
            )}
            <time dateTime={comment.createdAt} className="text-text-muted">
              {formatRelativeTime(comment.createdAt)}
            </time>
            {comment.isEdited && !comment.isDeleted && (
              <span className="text-text-muted">· Edited</span>
            )}
          </div>

          {editing ? (
            <form
              noValidate
              onSubmit={e => void editForm.handleSubmit(handleSaveEdit)(e)}
              className="mt-2 space-y-2"
            >
              <textarea
                rows={2}
                maxLength={1000}
                aria-label="Edit comment"
                aria-invalid={editForm.formState.errors.text ? true : undefined}
                className="w-full resize-none rounded-lg border border-border-subtle bg-bg-elevated px-3 py-2 text-sm leading-relaxed text-text-primary focus:border-accent-primary/60 focus:ring-3 focus:ring-accent-primary/15 focus:outline-none"
                {...editForm.register('text')}
              />
              {editForm.formState.errors.text && (
                <p role="alert" className="text-xs text-red-300">
                  {editForm.formState.errors.text.message}
                </p>
              )}
              {editError && <Alert variant="error">{editError}</Alert>}
              <div className="flex justify-end gap-2">
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={updateComment.isPending}
                  onClick={() => setEditing(false)}
                >
                  Cancel
                </Button>
                <Button
                  type="submit"
                  size="sm"
                  variant="primary"
                  loading={updateComment.isPending}
                >
                  Save
                </Button>
              </div>
            </form>
          ) : (
            <p
              className={`mt-1 text-sm leading-relaxed break-words whitespace-pre-wrap ${
                comment.isDeleted
                  ? 'italic text-text-muted'
                  : 'text-text-secondary'
              }`}
            >
              {comment.text}
            </p>
          )}

          {!editing && (
            <div className="mt-1.5 flex flex-wrap items-center gap-3 text-xs text-text-muted">
              {!isReply && !comment.isDeleted && (
                <button
                  type="button"
                  onClick={() => {
                    if (!requireVerifiedAuth('Sign in to reply')) return;
                    setReplyOpen(open => !open);
                  }}
                  className="font-medium transition-colors hover:text-text-primary"
                >
                  Reply
                </button>
              )}
              {isOwner && (
                <>
                  <button
                    type="button"
                    onClick={handleStartEdit}
                    className="font-medium transition-colors hover:text-text-primary"
                  >
                    Edit
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setDeleteError(null);
                      setDeleteOpen(true);
                    }}
                    className="font-medium transition-colors hover:text-red-400"
                  >
                    Delete
                  </button>
                </>
              )}
              {!isReply && comment.repliesCount > 0 && (
                <button
                  type="button"
                  onClick={() => setRepliesExpanded(open => !open)}
                  className="font-medium text-accent-primary transition-colors hover:text-accent-primary-hover"
                >
                  {repliesExpanded
                    ? 'Hide replies'
                    : `View ${comment.repliesCount} ${
                        comment.repliesCount === 1 ? 'reply' : 'replies'
                      }`}
                </button>
              )}
            </div>
          )}

          {replyOpen && (
            <div className="mt-3">
              <CommentComposer
                postId={postId}
                parentCommentId={comment.id}
                placeholder={`Reply to ${comment.author?.displayName ?? 'comment'}...`}
                submitLabel="Reply"
                autoFocus
                onCancel={() => setReplyOpen(false)}
                onSuccess={() => {
                  setReplyOpen(false);
                  setRepliesExpanded(true);
                }}
              />
            </div>
          )}

          {!isReply && repliesExpanded && (
            <div className="mt-3 space-y-3">
              {repliesQuery.isPending ? (
                <div className="py-2 text-text-muted">
                  <Spinner size="sm" label="Loading replies" />
                </div>
              ) : repliesQuery.isError ? (
                <Alert variant="error">Could not load replies.</Alert>
              ) : (
                <>
                  {replies.map(reply => (
                    <CommentItem
                      key={reply.id}
                      comment={reply}
                      postId={postId}
                      isReply
                    />
                  ))}
                  {repliesQuery.hasNextPage && (
                    <Button
                      size="sm"
                      variant="ghost"
                      loading={repliesQuery.isFetchingNextPage}
                      onClick={() => void repliesQuery.fetchNextPage()}
                    >
                      Load more replies
                    </Button>
                  )}
                </>
              )}
            </div>
          )}
        </div>
      </div>

      <Modal
        open={deleteOpen}
        onClose={
          deleteComment.isPending ? undefined : () => setDeleteOpen(false)
        }
        titleId={`delete-comment-${comment.id}`}
      >
        <h2
          id={`delete-comment-${comment.id}`}
          className="text-[17px] font-semibold"
        >
          Delete this comment?
        </h2>
        <p className="mt-2 text-[13px] leading-relaxed text-text-secondary">
          {comment.repliesCount > 0
            ? 'This comment has replies, so its text will be replaced with [deleted] to preserve the thread.'
            : 'This permanently deletes your comment.'}
        </p>
        {deleteError && (
          <Alert variant="error" className="mt-4">
            {deleteError}
          </Alert>
        )}
        <div className="mt-6 flex justify-end gap-2">
          <Button
            disabled={deleteComment.isPending}
            onClick={() => setDeleteOpen(false)}
          >
            Cancel
          </Button>
          <Button
            variant="danger-solid"
            loading={deleteComment.isPending}
            onClick={() => void handleConfirmDelete()}
          >
            Delete
          </Button>
        </div>
      </Modal>
    </div>
  );
}
