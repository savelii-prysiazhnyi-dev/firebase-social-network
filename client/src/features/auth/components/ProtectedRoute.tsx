import type { ReactNode } from 'react';
import { Button } from '../../../components/ui/Button';
import { EmptyState } from '../../../components/ui/EmptyState';
import { Spinner } from '../../../components/ui/Spinner';
import { useAuth } from '../hooks';

interface ProtectedRouteProps {
  children: ReactNode;
}

export function ProtectedRoute({ children }: ProtectedRouteProps) {
  const { firebaseUser, isAuthLoading, isVerified, openAuthModal } = useAuth();

  if (isAuthLoading) {
    return (
      <div className="flex min-h-[40vh] items-center justify-center text-text-muted">
        <Spinner size="lg" label="Checking authentication" />
      </div>
    );
  }

  if (!firebaseUser) {
    return (
      <div className="surface">
        <EmptyState
          icon="user"
          title="Sign in to continue"
          description="You need an account to view this page."
          action={
            <Button variant="primary" onClick={() => openAuthModal('sign-in')}>
              Sign in
            </Button>
          }
        />
      </div>
    );
  }

  if (!isVerified) {
    return (
      <div className="surface">
        <EmptyState
          icon="mail"
          title="Verify your email"
          description="Confirm your email address to unlock your account."
          action={
            <Button
              variant="primary"
              onClick={() => openAuthModal('verify-email')}
            >
              Open verification
            </Button>
          }
        />
      </div>
    );
  }

  return <>{children}</>;
}
