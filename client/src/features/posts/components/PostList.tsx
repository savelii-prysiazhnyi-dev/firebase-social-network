import { type ReactNode, useState } from 'react';
import { Alert } from '../../../components/ui/Alert';
import { Button } from '../../../components/ui/Button';
import { EmptyState } from '../../../components/ui/EmptyState';
import { Spinner } from '../../../components/ui/Spinner';
import type { Post } from '../types';
import { DeletePostModal } from './DeletePostModal';
import { EditPostModal } from './EditPostModal';
import { PostCard } from './PostCard';

interface PostListProps {
  posts: Post[];
  isPending: boolean;
  isError: boolean;
  hasNextPage: boolean;
  isFetchingNextPage: boolean;
  onLoadMore: () => void;
  onRetry: () => void;
  emptyTitle: string;
  emptyDescription: string;
  emptyAction?: ReactNode;
}

export function PostList({
  posts,
  isPending,
  isError,
  hasNextPage,
  isFetchingNextPage,
  onLoadMore,
  onRetry,
  emptyTitle,
  emptyDescription,
  emptyAction,
}: PostListProps) {
  const [editingPost, setEditingPost] = useState<Post | null>(null);
  const [deletingPost, setDeletingPost] = useState<Post | null>(null);

  if (isPending) {
    return (
      <div className="flex min-h-[30vh] items-center justify-center text-text-muted">
        <Spinner size="lg" label="Loading posts" />
      </div>
    );
  }

  const failure = isError && (
    <Alert variant="error" className="flex items-center justify-between gap-3">
      <span>Could not load posts. Check your connection and try again.</span>
      <Button size="sm" variant="secondary" onClick={onRetry}>
        Retry
      </Button>
    </Alert>
  );
  if (isError && !posts.length) return failure;
  if (posts.length === 0 && !hasNextPage) {
    return (
      <div className="surface">
        <EmptyState
          icon="message"
          title={emptyTitle}
          description={emptyDescription}
          action={emptyAction}
        />
      </div>
    );
  }

  return (
    <>
      <div className="space-y-3.5">
        {posts.map(post => (
          <PostCard
            key={post.id}
            post={post}
            onEdit={setEditingPost}
            onDelete={setDeletingPost}
          />
        ))}
      </div>

      {failure}
      {!posts.length && hasNextPage && (
        <p className="text-center text-sm text-text-muted">
          More results may be available.
        </p>
      )}
      {hasNextPage && !isError && (
        <div className="mt-5 flex justify-center">
          <Button
            variant="secondary"
            loading={isFetchingNextPage}
            onClick={onLoadMore}
          >
            Load more
          </Button>
        </div>
      )}

      <EditPostModal post={editingPost} onClose={() => setEditingPost(null)} />
      <DeletePostModal
        post={deletingPost}
        onClose={() => setDeletingPost(null)}
      />
    </>
  );
}
