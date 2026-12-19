import { useEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { SegmentedControl } from '../../components/ui/SegmentedControl';
import { PostComposer } from '../posts/components/PostComposer';
import { PostList } from '../posts/components/PostList';
import { useFeedPosts } from '../posts/hooks';
import type { FeedSort } from '../posts/types';

const SORT_OPTIONS = [
  { value: 'hot', label: 'Trending', icon: 'trending' },
  { value: 'latest', label: 'Latest', icon: 'clock' },
] as const;

interface FeedLocationState {
  focusComposer?: number;
}

export function FeedPage() {
  const [sort, setSort] = useState<FeedSort>('hot');
  const titleInputRef = useRef<HTMLInputElement | null>(null);
  const location = useLocation();
  const focusToken = (location.state as FeedLocationState | null)
    ?.focusComposer;

  const feedQuery = useFeedPosts(sort);
  const posts = feedQuery.data?.pages.flatMap(page => page.items) ?? [];

  useEffect(() => {
    if (focusToken && titleInputRef.current) {
      titleInputRef.current.scrollIntoView({
        behavior: 'smooth',
        block: 'center',
      });
      titleInputRef.current.focus();
    }
  }, [focusToken]);

  return (
    <div>
      <div className="mb-4 flex items-center justify-between">
        <h1 className="text-lg font-semibold">Feed</h1>
        <SegmentedControl
          ariaLabel="Sort posts"
          options={SORT_OPTIONS}
          value={sort}
          onChange={setSort}
        />
      </div>

      <PostComposer titleInputRef={titleInputRef} />

      <section aria-label="Posts">
        <PostList
          posts={posts}
          isPending={feedQuery.isPending}
          isError={feedQuery.isError}
          hasNextPage={Boolean(feedQuery.hasNextPage)}
          isFetchingNextPage={feedQuery.isFetchingNextPage}
          onLoadMore={() => void feedQuery.fetchNextPage()}
          onRetry={() => void feedQuery.refetch()}
          emptyTitle="No posts yet"
          emptyDescription="When people start sharing, their posts will show up here."
        />
      </section>
    </div>
  );
}
