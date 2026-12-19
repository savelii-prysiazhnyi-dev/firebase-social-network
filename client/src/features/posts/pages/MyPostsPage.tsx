import { useNavigate } from 'react-router-dom';
import { Button } from '../../../components/ui/Button';
import { Icon } from '../../../components/ui/Icon';
import { useAuth } from '../../auth/hooks';
import { PostList } from '../components/PostList';
import { useMyPosts } from '../hooks';
import type { Post } from '../types';

function dedupeById(items: Post[]): Post[] {
  const seen = new Set<string>();
  return items.filter(item => {
    if (seen.has(item.id)) return false;
    seen.add(item.id);
    return true;
  });
}

export function MyPostsPage() {
  const navigate = useNavigate();
  const { firebaseUser } = useAuth();
  const myPostsQuery = useMyPosts(firebaseUser?.uid);
  const posts = dedupeById(
    myPostsQuery.data?.pages.flatMap(page => page.items) ?? [],
  );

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
        <PostList
          posts={posts}
          isPending={myPostsQuery.isPending}
          isError={myPostsQuery.isError}
          hasNextPage={Boolean(myPostsQuery.hasNextPage)}
          isFetchingNextPage={myPostsQuery.isFetchingNextPage}
          onLoadMore={() => void myPostsQuery.fetchNextPage()}
          onRetry={() => void myPostsQuery.refetch()}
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
