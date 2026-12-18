import type { ReactNode } from 'react';
import { Spinner } from '../../../components/ui/Spinner';
import { useAuth } from '../hooks';

interface ProtectedRouteProps {
  children: ReactNode;
}

export function ProtectedRoute({ children }: ProtectedRouteProps) {
  const { firebaseUser, isAuthLoading, isVerified, openAuthModal } = useAuth();

  if (isAuthLoading) {
    return (
      <div className="flex min-h-[40vh] items-center justify-center">
        <Spinner size="lg" label="Checking authentication" />
      </div>
    );
  }

  if (!firebaseUser) {
    return (
      <div className="rounded-2xl border border-border-subtle bg-bg-surface p-8 text-center">
        <h1 className="text-xl font-semibold text-text-primary">
          Sign in required
        </h1>
        <p className="mt-2 text-sm text-text-secondary">
          Please sign in to access this page.
        </p>
        <button
          type="button"
          onClick={() => openAuthModal('sign-in')}
          className="mt-5 inline-flex min-h-11 items-center justify-center rounded-xl bg-accent-primary px-5 py-2.5 text-sm font-medium text-white transition hover:bg-accent-primary-hover focus-visible:ring-2 focus-visible:ring-accent-primary focus-visible:outline-none"
        >
          Sign in
        </button>
      </div>
    );
  }

  if (!isVerified) {
    return (
      <div className="rounded-2xl border border-border-subtle bg-bg-surface p-8 text-center">
        <h1 className="text-xl font-semibold text-text-primary">
          Verify your email
        </h1>
        <p className="mt-2 text-sm text-text-secondary">
          Please verify your email address to access your settings and posts.
        </p>
        <button
          type="button"
          onClick={() => openAuthModal('verify-email')}
          className="mt-5 inline-flex min-h-11 items-center justify-center rounded-xl bg-accent-primary px-5 py-2.5 text-sm font-medium text-white transition hover:bg-accent-primary-hover focus-visible:ring-2 focus-visible:ring-accent-primary focus-visible:outline-none"
        >
          Open verification
        </button>
      </div>
    );
  }

  return <>{children}</>;
}
