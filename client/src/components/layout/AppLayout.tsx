import type { ReactNode } from 'react';
import { Link, NavLink, useNavigate } from 'react-router-dom';
import { AuthModal } from '../../features/auth/components/AuthModal';
import { useAuth } from '../../features/auth/hooks';
import { Avatar } from '../ui/Avatar';
import { Button } from '../ui/Button';
import { Icon, type IconName } from '../ui/Icon';
import { Wordmark } from '../ui/Logo';
import { Sidebar } from './Sidebar';

interface AppLayoutProps {
  children: ReactNode;
}

function AuthActions({ compact = false }: { compact?: boolean }) {
  const { firebaseUser, isVerified, openAuthModal } = useAuth();

  if (firebaseUser && !isVerified) {
    return (
      <Button
        size="sm"
        variant="secondary"
        onClick={() => openAuthModal('verify-email')}
      >
        Verify email
      </Button>
    );
  }

  return (
    <div className="flex items-center gap-1.5">
      <Button
        size="sm"
        variant="ghost"
        onClick={() => openAuthModal('sign-in')}
      >
        Log in
      </Button>
      <Button
        size="sm"
        variant="inverse"
        onClick={() => openAuthModal('sign-up')}
        className={compact ? '' : 'px-3.5'}
      >
        Register
      </Button>
    </div>
  );
}

function MobileTab({
  to,
  icon,
  label,
}: {
  to: string;
  icon: IconName;
  label: string;
}) {
  return (
    <NavLink
      to={to}
      end
      className={({ isActive }) =>
        `flex min-h-12 flex-1 flex-col items-center justify-center gap-0.5 text-[11px] font-medium ${
          isActive ? 'text-text-primary' : 'text-text-muted'
        }`
      }
    >
      {({ isActive }) => (
        <>
          <Icon
            name={icon}
            size={19}
            className={isActive ? 'text-accent-primary' : ''}
          />
          {label}
        </>
      )}
    </NavLink>
  );
}

export function AppLayout({ children }: AppLayoutProps) {
  const { firebaseUser, profile, isVerified, requireVerifiedAuth } = useAuth();
  const navigate = useNavigate();
  const signedIn = Boolean(firebaseUser && isVerified);
  const displayName =
    profile?.displayName || firebaseUser?.displayName || 'Account';

  const handleNewPostClick = () => {
    if (!requireVerifiedAuth('Sign in to create a post')) return;
    void navigate('/', { state: { focusComposer: Date.now() } });
  };

  return (
    <div className="min-h-screen bg-bg-canvas text-text-primary">
      <Sidebar onNewPostClick={handleNewPostClick} />

      {/* Mobile top bar */}
      <header className="sticky top-0 z-20 flex h-14 items-center justify-between border-b border-border-subtle bg-bg-canvas/85 px-4 backdrop-blur-md md:hidden">
        <Link to="/" aria-label="Chirp home">
          <Wordmark />
        </Link>
        {signedIn && firebaseUser ? (
          <Link
            to={`/users/${firebaseUser.uid}`}
            aria-label="My profile"
            className="rounded-full"
          >
            <Avatar
              src={profile?.photoURL ?? firebaseUser.photoURL}
              name={displayName}
              size="sm"
            />
          </Link>
        ) : (
          <AuthActions compact />
        )}
      </header>

      <div className="pb-24 md:pb-12 md:pl-[232px]">
        {/* Desktop top bar: fixed height so the page never jumps on sign-in */}
        <div className="hidden h-14 items-center justify-end px-8 md:flex">
          {!signedIn && <AuthActions />}
        </div>

        <main className="mx-auto w-full max-w-[640px] px-4 pt-5 sm:px-6 md:pt-2">
          {children}
        </main>
      </div>

      {/* Mobile bottom navigation */}
      <nav
        aria-label="Mobile"
        className="fixed inset-x-0 bottom-0 z-20 flex items-center border-t border-border-subtle bg-bg-canvas/90 px-2 pb-[env(safe-area-inset-bottom)] backdrop-blur-md md:hidden"
      >
        <MobileTab to="/" icon="home" label="Feed" />
        {signedIn ? (
          <MobileTab to="/my-posts" icon="fileText" label="My Posts" />
        ) : (
          <button
            type="button"
            onClick={() => requireVerifiedAuth('Sign in to view your posts')}
            className="flex min-h-12 flex-1 flex-col items-center justify-center gap-0.5 text-[11px] font-medium text-text-muted"
          >
            <Icon name="fileText" size={19} />
            My Posts
          </button>
        )}
        <div className="flex flex-1 justify-center">
          <button
            type="button"
            onClick={handleNewPostClick}
            aria-label="New post"
            className="flex h-10 w-10 items-center justify-center rounded-full bg-accent-primary text-white transition-colors hover:bg-accent-primary-hover"
          >
            <Icon name="plus" size={20} />
          </button>
        </div>
        {signedIn && firebaseUser ? (
          <MobileTab
            to={`/users/${firebaseUser.uid}`}
            icon="user"
            label="Profile"
          />
        ) : (
          <button
            type="button"
            onClick={() => requireVerifiedAuth('Sign in to view your profile')}
            className="flex min-h-12 flex-1 flex-col items-center justify-center gap-0.5 text-[11px] font-medium text-text-muted"
          >
            <Icon name="user" size={19} />
            Profile
          </button>
        )}
      </nav>

      <AuthModal />
    </div>
  );
}
