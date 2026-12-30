import { visiblePosts } from '../../posts/cache';
import { useNavigate, useParams } from 'react-router-dom';
import { Avatar } from '../../../components/ui/Avatar';
import { Button } from '../../../components/ui/Button';
import { EmptyState } from '../../../components/ui/EmptyState';
import { Icon } from '../../../components/ui/Icon';
import { Spinner } from '../../../components/ui/Spinner';
import { ApiError } from '../../../lib/api';
import { useAuth } from '../../auth/hooks';
import { PostList } from '../../posts/components/PostList';
import { useUserPosts } from '../../posts/hooks';
import { useUserPresence } from '../../realtime/hooks';
import { formatPresenceLabel } from '../../realtime/lib/realtime-helpers';
import { usePublicProfile } from '../hooks';

export function PublicProfilePage() {
  const { uid } = useParams<{ uid: string }>();
  const { firebaseUser } = useAuth();
  const navigate = useNavigate();
  const profileQuery = usePublicProfile(uid);
  const postsQuery = useUserPosts(uid);
  const presence = useUserPresence(uid);
  const presenceLabel = formatPresenceLabel(
    presence.state,
    presence.lastChanged,
  );

  if (profileQuery.isPending) {
    return (
      <div className="flex min-h-[40vh] items-center justify-center text-text-muted">
        <Spinner size="lg" label="Loading profile" />
      </div>
    );
  }

  if (profileQuery.isError || !profileQuery.data) {
    const notFound =
      profileQuery.error instanceof ApiError &&
      profileQuery.error.statusCode === 404;
    return (
      <div className="surface">
        <EmptyState
          icon="user"
          title={notFound ? 'Profile not found' : 'Could not load profile'}
          description={
            notFound
              ? 'This account may have been deleted.'
              : 'Check your connection and try again.'
          }
          action={
            <Button onClick={() => void navigate('/')}>Back to feed</Button>
          }
        />
      </div>
    );
  }

  const user = profileQuery.data;
  const isOwner = firebaseUser?.uid === user.uid;
  const joined = new Date(user.createdAt).toLocaleDateString(undefined, {
    month: 'long',
    year: 'numeric',
  });
  const name = user.displayName || 'Chirp user';
  const posts = visiblePosts(postsQuery.data?.pages);

  return (
    <div className="space-y-6">
      <section className="surface spotlight overflow-hidden px-6 pt-8 pb-6">
        <div className="flex flex-col items-center gap-4 text-center sm:flex-row sm:items-end sm:gap-5 sm:text-left">
          <Avatar src={user.photoURL} name={name} size="xl" />
          <div className="min-w-0 flex-1">
            <h1 className="truncate text-xl font-semibold">{name}</h1>
            <div className="mt-1 flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-[13px] text-text-muted sm:justify-start">
              <span className="inline-flex items-center gap-1.5">
                <Icon name="calendar" size={14} />
                Joined {joined}
              </span>
              {presenceLabel && (
                <span className="inline-flex items-center gap-1.5">
                  <span
                    aria-hidden="true"
                    className={`h-2 w-2 rounded-full ${
                      presence.state === 'online'
                        ? 'bg-emerald-400'
                        : 'bg-text-muted/60'
                    }`}
                  />
                  <span
                    className={
                      presence.state === 'online'
                        ? 'font-medium text-emerald-400'
                        : undefined
                    }
                  >
                    {presenceLabel}
                  </span>
                </span>
              )}
            </div>
          </div>
          {isOwner && (
            <Button size="sm" onClick={() => void navigate('/settings')}>
              Edit profile
            </Button>
          )}
        </div>
        {user.bio && (
          <p className="mt-5 max-w-prose text-center text-sm leading-relaxed text-text-secondary sm:text-left">
            {user.bio}
          </p>
        )}
      </section>

      <section aria-labelledby="profile-posts">
        <h2
          id="profile-posts"
          className="mb-3 text-[11px] font-semibold tracking-wider text-text-muted uppercase"
        >
          Posts
        </h2>
        <Button
          size="sm"
          variant="ghost"
          disabled={postsQuery.isFetching}
          onClick={() => void postsQuery.refresh()}
        >
          Refresh
        </Button>
        <PostList
          posts={posts}
          isPending={postsQuery.isPending}
          isError={postsQuery.isError}
          hasNextPage={Boolean(postsQuery.hasNextPage)}
          isFetchingNextPage={postsQuery.isFetching}
          onLoadMore={() =>
            void postsQuery.fetchNextPage({ cancelRefetch: false })
          }
          onRetry={() =>
            postsQuery.isFetchNextPageError
              ? void postsQuery.fetchNextPage({ cancelRefetch: false })
              : void postsQuery.refresh()
          }
          emptyTitle="No posts yet"
          emptyDescription={
            isOwner
              ? 'Posts you publish will appear here.'
              : `${user.firstName || 'This user'} hasn't posted anything yet.`
          }
        />
      </section>
    </div>
  );
}
