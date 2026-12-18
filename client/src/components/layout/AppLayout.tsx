import type { ReactNode } from 'react';
import { Link, NavLink, useNavigate } from 'react-router-dom';
import { AuthModal } from '../../features/auth/components/AuthModal';
import { useAuth } from '../../features/auth/hooks';
import { Avatar } from '../ui/Avatar';
import { Sidebar } from './Sidebar';

interface AppLayoutProps {
  children: ReactNode;
}

export function AppLayout({ children }: AppLayoutProps) {
  const {
    firebaseUser,
    profile,
    isVerified,
    openAuthModal,
    requireVerifiedAuth,
  } = useAuth();
  const navigate = useNavigate();

  const handleNewPostClick = () => {
    if (!requireVerifiedAuth('Sign in to create a post')) return;
    void navigate('/?compose=1');
  };

  return (
    <div className="min-h-screen bg-bg-canvas text-text-primary">
      <Sidebar onNewPostClick={handleNewPostClick} />

      {/* Mobile top bar */}
      <header className="sticky top-0 z-20 flex items-center justify-between border-b border-border-subtle bg-bg-sidebar/95 px-4 py-3 backdrop-blur md:hidden">
        <Link to="/" className="flex items-center gap-2">
          <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-accent-primary text-sm font-bold text-white">
            C
          </span>
          <span className="text-base font-semibold tracking-tight">Chirp</span>
        </Link>

        {firebaseUser && isVerified ? (
          <div className="flex items-center gap-2">
            <Link
              to={`/users/${firebaseUser.uid}`}
              aria-label="My profile"
              className="rounded-full"
            >
              <Avatar
                src={profile?.photoURL ?? firebaseUser.photoURL}
                name={
                  profile?.displayName || firebaseUser.displayName || 'User'
                }
                size="sm"
              />
            </Link>
            <Link
              to="/settings"
              aria-label="Settings"
              className="flex h-10 w-10 items-center justify-center rounded-xl border border-border-subtle bg-bg-elevated text-text-secondary"
            >
              ⚙
            </Link>
          </div>
        ) : (
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => openAuthModal('sign-in')}
              className="min-h-10 rounded-xl px-3 text-sm font-medium text-text-secondary hover:text-text-primary"
            >
              Log in
            </button>
            <button
              type="button"
              onClick={() => openAuthModal('sign-up')}
              className="min-h-10 rounded-full bg-accent-primary px-4 text-sm font-medium text-white hover:bg-accent-primary-hover"
            >
              Register
            </button>
          </div>
        )}
      </header>

      {/* Main area shifted right on desktop */}
      <div className="pb-20 md:pb-12 md:pl-60">
        {/* Desktop top-right guest auth bar */}
        {(!firebaseUser || !isVerified) && (
          <div className="hidden justify-end gap-3 px-6 pt-4 md:flex">
            {firebaseUser && !isVerified ? (
              <button
                type="button"
                onClick={() => openAuthModal('verify-email')}
                className="min-h-10 rounded-full border border-accent-primary/40 bg-accent-primary-soft px-4 text-sm font-medium text-accent-primary transition hover:bg-accent-primary/20"
              >
                Verify email
              </button>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => openAuthModal('sign-in')}
                  className="min-h-10 rounded-xl px-3.5 text-sm font-medium text-text-secondary transition hover:bg-bg-hover hover:text-text-primary focus-visible:ring-2 focus-visible:ring-accent-primary focus-visible:outline-none"
                >
                  Log in
                </button>
                <button
                  type="button"
                  onClick={() => openAuthModal('sign-up')}
                  className="min-h-10 rounded-full bg-accent-primary px-4 text-sm font-medium text-white transition hover:bg-accent-primary-hover focus-visible:ring-2 focus-visible:ring-accent-primary focus-visible:outline-none"
                >
                  Register
                </button>
              </>
            )}
          </div>
        )}

        <main className="mx-auto w-full max-w-2xl px-4 py-6 sm:px-6">
          {children}
        </main>
      </div>

      {/* Mobile bottom nav */}
      <nav
        aria-label="Mobile navigation"
        className="fixed inset-x-0 bottom-0 z-20 flex items-center justify-around border-t border-border-subtle bg-bg-sidebar/95 px-2 py-2 backdrop-blur md:hidden"
      >
        <NavLink
          to="/"
          end
          className={({ isActive }) =>
            `flex min-h-11 items-center rounded-xl px-4 text-sm font-medium ${
              isActive ? 'text-accent-primary' : 'text-text-secondary'
            }`
          }
        >
          Feed
        </NavLink>
        <button
          type="button"
          onClick={handleNewPostClick}
          className="flex min-h-11 items-center rounded-full bg-accent-primary px-5 text-sm font-medium text-white"
        >
          + Post
        </button>
        <button
          type="button"
          onClick={() => {
            if (!requireVerifiedAuth('Sign in to view your profile')) return;
            if (firebaseUser) {
              void navigate(`/users/${firebaseUser.uid}`);
            }
          }}
          className="flex min-h-11 items-center rounded-xl px-4 text-sm font-medium text-text-secondary"
        >
          Profile
        </button>
      </nav>

      <AuthModal />
    </div>
  );
}
