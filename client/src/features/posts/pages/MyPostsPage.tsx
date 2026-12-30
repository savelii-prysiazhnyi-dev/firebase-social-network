import { visiblePosts } from '../cache';
import { useNavigate } from 'react-router-dom';
import { Button } from '../../../components/ui/Button';
import { Icon } from '../../../components/ui/Icon';
import { useAuth } from '../../auth/hooks';
import { PostList } from '../components/PostList';
import { useMyPosts } from '../hooks';
export function MyPostsPage() {
  const navigate = useNavigate();
  const { firebaseUser } = useAuth();
  const myPostsQuery = useMyPosts(firebaseUser?.uid);
  const posts = visiblePosts(myPostsQuery.data?.pages);
  const handleCompose = () => {
    void navigate('/', { state: { focusComposer: Date.now() } });
  };

  return (
    <div>
      <div className="mb-4 flex items-center justify-between">
        <h1 className="text-lg font-semibold">My Posts</h1>
        <Button
          size="sm"
          variant="primary"
          icon={<Icon name="plus" size={15} />}
          onClick={handleCompose}
        >
          New post
        </Button>
      </div>

      <section aria-label="Your posts">
        <Button
          size="sm"
          variant="ghost"
          disabled={myPostsQuery.isFetching}
          onClick={() => void myPostsQuery.refresh()}
        >
          Refresh
        </Button>
        <PostList
          posts={posts}
          isPending={myPostsQuery.isPending}
          isError={myPostsQuery.isError}
          hasNextPage={Boolean(myPostsQuery.hasNextPage)}
          isFetchingNextPage={myPostsQuery.isFetching}
          onLoadMore={() =>
            void myPostsQuery.fetchNextPage({ cancelRefetch: false })
          }
          onRetry={() =>
            myPostsQuery.isFetchNextPageError
              ? void myPostsQuery.fetchNextPage({ cancelRefetch: false })
              : void myPostsQuery.refresh()
          }
          emptyTitle="You haven't posted yet"
          emptyDescription="Share an update, thought, or photo to see it here."
          emptyAction={
            <Button variant="primary" onClick={handleCompose}>
              Create your first post
            </Button>
          }
        />
      </section>
    </div>
  );
}
