import { useState } from 'react';
import { Alert } from '../../../components/ui/Alert';
import { Button } from '../../../components/ui/Button';
import { Modal } from '../../../components/ui/Modal';
import { ApiError } from '../../../lib/api';
import { useAuth } from '../../auth/hooks';
import { useDeletePost } from '../hooks';
import type { Post } from '../types';

interface DeletePostModalProps {
  post: Post | null;
  onClose: () => void;
  onDeleted?: () => void;
}

export function DeletePostModal({
  post,
  onClose,
  onDeleted,
}: DeletePostModalProps) {
  const { firebaseUser, requireVerifiedAuth } = useAuth();
  const deletePost = useDeletePost();
  const [error, setError] = useState<string | null>(null);

  const handleConfirm = async () => {
    if (
      !post ||
      !firebaseUser ||
      post.authorId !== firebaseUser.uid ||
      !requireVerifiedAuth()
    )
      return;
    setError(null);
    try {
      await deletePost.mutateAsync({
        postId: post.id,
        viewerUid: firebaseUser.uid,
      });
      onClose();
      onDeleted?.();
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
      } else {
        setError('Could not delete post. Please try again.');
      }
    }
  };

  return (
    <Modal
      open={Boolean(post)}
      onClose={deletePost.isPending ? undefined : onClose}
      titleId="delete-post-title"
    >
      <h2 id="delete-post-title" className="text-[17px] font-semibold">
        Delete this post?
      </h2>
      <p className="mt-2 text-[13px] leading-relaxed text-text-secondary">
        This permanently removes the post, its photo, and all reactions and
        comments.
      </p>
      {error && (
        <Alert variant="error" className="mt-4">
          {error}
        </Alert>
      )}
      <div className="mt-6 flex justify-end gap-2">
        <Button disabled={deletePost.isPending} onClick={onClose}>
          Cancel
        </Button>
        <Button
          variant="danger-solid"
          loading={deletePost.isPending}
          onClick={() => void handleConfirm()}
        >
          Delete post
        </Button>
      </div>
    </Modal>
  );
}
