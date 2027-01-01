import { visiblePosts } from '../posts/cache';
import { Alert } from '../../components/ui/Alert';

import { useEffect, useRef, useState } from 'react';
import { useLocation, useSearchParams } from 'react-router-dom';
import { Button } from '../../components/ui/Button';
import { Icon } from '../../components/ui/Icon';
import { SegmentedControl } from '../../components/ui/SegmentedControl';
import { useAuth } from '../auth/hooks';
import { PostComposer } from '../posts/components/PostComposer';
import { PostList } from '../posts/components/PostList';
import { useFeedPosts } from '../posts/hooks';
import type { FeedSort, SearchSort } from '../posts/types';
import { NewPostsBanner } from '../realtime/components/NewPostsBanner';
import { useNewPostsSignal } from '../realtime/hooks';

const SORT_OPTIONS = [
  { value: 'hot', label: 'Trending', icon: 'trending' },
  { value: 'latest', label: 'Latest', icon: 'clock' },
] as const;

const SEARCH_OPTIONS = [
  { value: 'relevant', label: 'Relevant' },
  ...SORT_OPTIONS.map(({ value, label }) => ({ value, label })),
] as const;

interface FeedLocationState {
  focusComposer?: number;
  deletionRequested?: boolean;
  signOutFailed?: boolean;
}

export function FeedPage() {
  const { firebaseUser } = useAuth();
  const [ownPost, setOwnPost] = useState(false);
  const [sort, setSort] = useState<FeedSort>('hot');
  const titleInputRef = useRef<HTMLInputElement | null>(null);
  const location = useLocation();
  const [searchParams, setSearchParams] = useSearchParams();
  const query = (searchParams.get('q') ?? '').trim();
  const state = location.state as FeedLocationState | null;
  const focusToken = state?.focusComposer;

  const requestedSort = searchParams.get('searchSort');
  const searchSort: SearchSort =
    requestedSort === 'hot' || requestedSort === 'latest'
      ? requestedSort
      : 'relevant';
  const effectiveSort = query ? searchSort : sort;
  const feedQuery = useFeedPosts(effectiveSort, query);
  const { hasNewPosts, acknowledge } = useNewPostsSignal(
    firebaseUser?.uid ?? null,
    `${effectiveSort}:${query}`,
  );
  const posts = visiblePosts(feedQuery.data?.pages);

  useEffect(() => {
    if (focusToken && titleInputRef.current) {
      titleInputRef.current.scrollIntoView({
        behavior: 'smooth',
        block: 'center',
      });
      titleInputRef.current.focus();
    }
  }, [focusToken]);

  const clearSearch = () => {
    setSearchParams({}, { replace: true });
  };

  const handleRefreshNewPosts = () => {
    void feedQuery.refresh().then(success => {
      if (success) {
        acknowledge();
        setOwnPost(false);
      }
    });
  };

  return (
    <div>
      {state?.deletionRequested && (!firebaseUser || state.signOutFailed) && (
        <Alert
          className="mb-4"
          variant={state.signOutFailed ? 'error' : 'success'}
        >
          Account deletion requested. Your data is being removed in the
          background.
          {state.signOutFailed &&
            ' We couldn’t sign you out. Please sign out manually on this device.'}
        </Alert>
      )}
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-lg font-semibold">
          {query ? 'Search results' : 'Feed'}
        </h1>
        <div className="flex items-center gap-1">
          <Button
            size="sm"
            variant="ghost"
            aria-label="Refresh posts"
            disabled={feedQuery.isFetching}
            onClick={handleRefreshNewPosts}
          >
            <Icon name="refreshCw" size={16} />
          </Button>
          {!query && (
            <SegmentedControl
              ariaLabel="Sort posts"
              options={SORT_OPTIONS}
              value={sort}
              onChange={setSort}
            />
          )}
        </div>
      </div>

      {query && (
        <div className="mb-3">
          <SegmentedControl<SearchSort>
            ariaLabel="Sort search results"
            options={SEARCH_OPTIONS}
            value={searchSort}
            onChange={value =>
              setSearchParams(
                { q: query, searchSort: value },
                { replace: true },
              )
            }
          />
        </div>
      )}
      {query ? (
        <div className="mb-4 flex items-center justify-between gap-3 rounded-lg border border-border-subtle bg-bg-surface px-3.5 py-2.5 text-[13px]">
          <span className="truncate text-text-secondary">
            Showing posts matching{' '}
            <span className="font-medium text-text-primary">
              &ldquo;{query}&rdquo;
            </span>
          </span>
          <Button
            size="sm"
            variant="ghost"
            icon={<Icon name="x" size={14} />}
            onClick={clearSearch}
          >
            Clear
          </Button>
        </div>
      ) : (
        <PostComposer
          onCreated={() => setOwnPost(true)}
          titleInputRef={titleInputRef}
        />
      )}

      {!query && (hasNewPosts || ownPost) && (
        <NewPostsBanner onRefresh={handleRefreshNewPosts} />
      )}

      <section aria-label="Posts">
        <PostList
          posts={posts}
          isPending={feedQuery.isPending}
          isError={feedQuery.isError}
          hasNextPage={Boolean(feedQuery.hasNextPage)}
          isFetchingNextPage={feedQuery.isFetching}
          onLoadMore={() =>
            void feedQuery.fetchNextPage({ cancelRefetch: false })
          }
          onRetry={() =>
            feedQuery.isFetchNextPageError
              ? void feedQuery.fetchNextPage({ cancelRefetch: false })
              : void feedQuery.refresh()
          }
          emptyTitle={query ? 'No matching posts' : 'No posts yet'}
          emptyDescription={
            query
              ? `Nothing matched "${query}". Try a different keyword or clear the search.`
              : 'When people start sharing, their posts will show up here.'
          }
          emptyAction={
            query ? (
              <Button onClick={clearSearch}>Clear search</Button>
            ) : undefined
          }
        />
      </section>
    </div>
  );
}
