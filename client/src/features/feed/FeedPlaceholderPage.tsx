import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Avatar } from '../../components/ui/Avatar';
import { apiClient } from '../../lib/api';
import { useAuth } from '../auth/hooks';

interface HealthResponse {
  status: string;
}

export function FeedPlaceholderPage() {
  const { firebaseUser, profile, isVerified, requireVerifiedAuth } = useAuth();
  const [sort, setSort] = useState<'hot' | 'latest'>('hot');

  const health = useQuery({
    queryKey: ['health'],
    queryFn: async () => {
      const { data } = await apiClient.get<HealthResponse>('/health');
      return data;
    },
  });

  const handleGatedInteraction = (prompt: string) => {
    requireVerifiedAuth(prompt);
  };

  return (
    <div className="space-y-6">
      {/* Feed header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-[11px] font-medium tracking-wider text-text-muted uppercase">
            {health.data?.status === 'ok' ? 'API Connected' : 'Connecting...'}
          </p>
          <h1 className="text-2xl font-semibold tracking-tight text-text-primary">
            Feed
          </h1>
        </div>

        {/* Alloy-style segmented pill toggle */}
        <div
          role="tablist"
          aria-label="Sort posts"
          className="inline-flex rounded-xl border border-border-subtle bg-bg-surface p-1"
        >
          <button
            type="button"
            role="tab"
            aria-selected={sort === 'hot'}
            onClick={() => setSort('hot')}
            className={`rounded-lg px-3.5 py-1.5 text-xs font-medium transition ${
              sort === 'hot'
                ? 'bg-bg-elevated text-text-primary'
                : 'text-text-secondary hover:text-text-primary'
            }`}
          >
            Trending
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={sort === 'latest'}
            onClick={() => setSort('latest')}
            className={`rounded-lg px-3.5 py-1.5 text-xs font-medium transition ${
              sort === 'latest'
                ? 'bg-bg-elevated text-text-primary'
                : 'text-text-secondary hover:text-text-primary'
            }`}
          >
            Latest
          </button>
        </div>
      </div>

      {/* Inline X-style composer shell (wired to POST /api/posts in Phase 2) */}
      <section
        aria-label="Create a post"
        className="rounded-2xl border border-border-subtle bg-bg-surface p-4"
      >
        <div className="flex items-start gap-3">
          <Avatar
            src={profile?.photoURL ?? firebaseUser?.photoURL}
            name={profile?.displayName || firebaseUser?.displayName || 'Guest'}
            size="md"
          />
          <div className="flex-1 space-y-3">
            <button
              type="button"
              onClick={() =>
                handleGatedInteraction('Sign in to publish a post on Chirp')
              }
              className="w-full rounded-xl border border-border-subtle bg-bg-elevated px-3.5 py-3 text-left text-sm text-text-muted transition hover:border-border-strong"
            >
              {isVerified
                ? 'What is on your mind? (Post composer launches in Phase 2)'
                : 'Sign in to share a post with the community...'}
            </button>
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() =>
                  handleGatedInteraction('Sign in to publish a post on Chirp')
                }
                className="min-h-10 rounded-xl bg-accent-primary px-4 py-2 text-xs font-medium text-white transition hover:bg-accent-primary-hover"
              >
                Post
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* Feed empty-state card */}
      <article className="rounded-2xl border border-border-subtle bg-bg-surface p-6">
        <h2 className="text-lg font-semibold text-text-primary">
          Welcome to Chirp
        </h2>
        <p className="mt-2 text-sm leading-relaxed text-text-secondary">
          Authentication, email verification, Google OAuth, and user profiles
          are live. Post creation, reactions, and the ranked{' '}
          <span className="text-text-primary">{sort}</span> feed arrive next in
          Phases 2–3.
        </p>
        <div className="mt-4 flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() =>
              handleGatedInteraction('Sign in to like posts on Chirp')
            }
            className="min-h-9 rounded-full border border-border-subtle bg-bg-elevated px-3.5 text-xs font-medium text-text-secondary transition hover:border-border-strong hover:text-text-primary"
          >
            Like
          </button>
          <button
            type="button"
            onClick={() =>
              handleGatedInteraction('Sign in to comment on posts')
            }
            className="min-h-9 rounded-full border border-border-subtle bg-bg-elevated px-3.5 text-xs font-medium text-text-secondary transition hover:border-border-strong hover:text-text-primary"
          >
            Comment
          </button>
        </div>
      </article>
    </div>
  );
}
