import { Link, useParams } from 'react-router-dom';
import { Alert } from '../../../components/ui/Alert';
import { Avatar } from '../../../components/ui/Avatar';
import { Spinner } from '../../../components/ui/Spinner';
import { useAuth } from '../../auth/hooks';
import { usePublicProfile } from '../hooks';

export function PublicProfilePage() {
  const { uid } = useParams<{ uid: string }>();
  const { firebaseUser } = useAuth();
  const profileQuery = usePublicProfile(uid);

  if (profileQuery.isPending) {
    return (
      <div className="flex min-h-[40vh] items-center justify-center">
        <Spinner size="lg" label="Loading profile" />
      </div>
    );
  }

  if (profileQuery.isError || !profileQuery.data) {
    return (
      <Alert variant="error">
        {profileQuery.error?.message || 'User profile could not be found.'}
      </Alert>
    );
  }

  const user = profileQuery.data;
  const isOwner = firebaseUser?.uid === user.uid;
  const joinedDate = new Date(user.createdAt).toLocaleDateString(undefined, {
    month: 'long',
    year: 'numeric',
  });

  return (
    <div className="space-y-6">
      {/* Alloy-style spotlight profile header card */}
      <section className="alloy-spotlight rounded-2xl border border-border-subtle bg-bg-surface p-6 sm:p-8">
        <div className="flex flex-col items-start gap-5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
            <Avatar src={user.photoURL} name={user.displayName} size="xl" />
            <div>
              <h1 className="text-2xl font-semibold tracking-tight text-text-primary">
                {user.displayName || 'Chirp User'}
              </h1>
              <p className="mt-1 text-xs text-text-muted">
                Joined {joinedDate}
              </p>
              {user.bio && (
                <p className="mt-3 max-w-lg text-sm leading-relaxed text-text-secondary">
                  {user.bio}
                </p>
              )}
            </div>
          </div>

          {isOwner && (
            <Link
              to="/settings"
              className="inline-flex min-h-10 shrink-0 items-center rounded-xl border border-border-strong bg-bg-elevated px-4 text-xs font-medium text-text-primary transition hover:bg-bg-hover"
            >
              Edit profile
            </Link>
          )}
        </div>
      </section>

      {/* Posts section shell (wired to GET /api/users/:uid/posts in Phase 2) */}
      <section className="space-y-3">
        <h2 className="text-sm font-semibold tracking-tight text-text-secondary uppercase">
          Posts
        </h2>
        <div className="rounded-2xl border border-border-subtle bg-bg-surface p-6 text-sm text-text-secondary">
          Posts by{' '}
          <span className="font-medium text-text-primary">
            {user.displayName}
          </span>{' '}
          will appear here once Post CRUD launches in Phase 2.
        </div>
      </section>
    </div>
  );
}
