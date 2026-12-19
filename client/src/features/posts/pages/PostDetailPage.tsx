import { useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Button } from '../../../components/ui/Button';
import { EmptyState } from '../../../components/ui/EmptyState';
import { Icon } from '../../../components/ui/Icon';
import { Spinner } from '../../../components/ui/Spinner';
import { ApiError } from '../../../lib/api';
import { CommentsSection } from '../../comments/components/CommentsSection';
import { DeletePostModal } from '../components/DeletePostModal';
import { EditPostModal } from '../components/EditPostModal';
import { PostCard } from '../components/PostCard';
import { usePost } from '../hooks';
import type { Post } from '../types';

export function PostDetailPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const postQuery = usePost(id);
  const [editingPost, setEditingPost] = useState<Post | null>(null);
  const [deletingPost, setDeletingPost] = useState<Post | null>(null);

  if (postQuery.isPending) {
    return (
      <div className="flex min-h-[40vh] items-center justify-center text-text-muted">
        <Spinner size="lg" label="Loading post" />
      </div>
    );
  }

  if (postQuery.isError || !postQuery.data) {
    const notFound =
      postQuery.error instanceof ApiError && postQuery.error.statusCode === 404;
    return (
      <div className="surface">
        <EmptyState
          icon="message"
          title={notFound ? 'Post not found' : 'Could not load post'}
          description={
            notFound
              ? 'This post may have been deleted.'
              : 'Check your connection and try again.'
          }
          action={
            <Button onClick={() => void navigate('/')}>Back to feed</Button>
          }
        />
      </div>
    );
  }

  const post = postQuery.data;

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2">
        <Button
          size="sm"
          variant="ghost"
          icon={<Icon name="arrowLeft" size={15} />}
          onClick={() => void navigate(-1)}
        >
          Back
        </Button>
      </div>

      <PostCard
        post={post}
        detailView
        onEdit={setEditingPost}
        onDelete={setDeletingPost}
      />

      <CommentsSection postId={post.id} commentsCount={post.commentsCount} />

      <EditPostModal post={editingPost} onClose={() => setEditingPost(null)} />
      <DeletePostModal
        post={deletingPost}
        onClose={() => setDeletingPost(null)}
        onDeleted={() => void navigate('/')}
      />
    </div>
  );
}
