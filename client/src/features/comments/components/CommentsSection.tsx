import { Alert } from '../../../components/ui/Alert';
import { Button } from '../../../components/ui/Button';
import { Spinner } from '../../../components/ui/Spinner';
import { useAuth } from '../../auth/hooks';
import { TypingIndicator } from '../../realtime/components/TypingIndicator';
import { useTypingViewers } from '../../realtime/hooks';
import { usePostComments } from '../hooks';
import { CommentComposer } from './CommentComposer';
import { CommentItem } from './CommentItem';

interface CommentsSectionProps {
  postId: string;
  commentsCount: number;
}

export function CommentsSection({
  postId,
  commentsCount,
}: CommentsSectionProps) {
  const { firebaseUser } = useAuth();
  const commentsQuery = usePostComments(postId);
  const typingNames = useTypingViewers(postId, firebaseUser?.uid ?? null);
  const rawComments =
    commentsQuery.data?.pages.flatMap(page => page.items) ?? [];
  const seenCommentIds = new Set<string>();
  const comments = rawComments.filter(comment => {
    if (seenCommentIds.has(comment.id)) return false;
    seenCommentIds.add(comment.id);
    return true;
  });

  return (
    <section aria-labelledby="comments-heading" className="surface p-4 sm:p-5">
      <h2 id="comments-heading" className="mb-4 text-sm font-semibold">
        Comments ({commentsCount})
      </h2>

      <div className="mb-5">
        <CommentComposer postId={postId} />
      </div>

      <TypingIndicator names={typingNames} />

      {commentsQuery.isPending ? (
        <div className="flex justify-center py-6 text-text-muted">
          <Spinner size="md" label="Loading comments" />
        </div>
      ) : commentsQuery.isError ? (
        <Alert
          variant="error"
          className="flex items-center justify-between gap-3"
        >
          <span>Could not load comments.</span>
          <Button
            size="sm"
            variant="secondary"
            onClick={() => void commentsQuery.refetch()}
          >
            Retry
          </Button>
        </Alert>
      ) : comments.length === 0 ? (
        <p className="py-4 text-center text-[13px] text-text-muted">
          No comments yet. Start the conversation above.
        </p>
      ) : (
        <div className="divide-y divide-border-subtle">
          {comments.map(comment => (
            <CommentItem key={comment.id} comment={comment} postId={postId} />
          ))}
        </div>
      )}

      {commentsQuery.hasNextPage && (
        <div className="mt-4 flex justify-center">
          <Button
            size="sm"
            variant="secondary"
            loading={commentsQuery.isFetchingNextPage}
            onClick={() => void commentsQuery.fetchNextPage()}
          >
            Load more comments
          </Button>
        </div>
      )}
    </section>
  );
}
