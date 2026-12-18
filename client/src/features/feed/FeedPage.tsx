import { useState } from 'react';
import { EmptyState } from '../../components/ui/EmptyState';
import { SegmentedControl } from '../../components/ui/SegmentedControl';

type FeedSort = 'hot' | 'latest';

const SORT_OPTIONS = [
  { value: 'hot', label: 'Trending', icon: 'trending' },
  { value: 'latest', label: 'Latest', icon: 'clock' },
] as const;

export function FeedPage() {
  const [sort, setSort] = useState<FeedSort>('hot');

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

      <section aria-label="Posts" className="surface">
        <EmptyState
          icon="message"
          title="No posts yet"
          description="When people start sharing, their posts will show up here."
        />
      </section>
    </div>
  );
}
