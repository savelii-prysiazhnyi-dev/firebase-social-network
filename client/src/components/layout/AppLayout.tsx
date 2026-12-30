import { viewerAvatar } from '../../features/auth/viewer-avatar';
import { type FormEvent, type ReactNode, useEffect, useState } from 'react';
import {
  Link,
  NavLink,
  useLocation,
  useNavigate,
  useSearchParams,
} from 'react-router-dom';
import { AuthModal } from '../../features/auth/components/AuthModal';
import { useAuth } from '../../features/auth/hooks';
import { useUnreadNotifications } from '../../features/realtime/hooks';
import { formatUnreadBadge } from '../../features/realtime/lib/realtime-helpers';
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
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const urlQuery = searchParams.get('q') ?? '';
  const [mobileSearchOpen, setMobileSearchOpen] = useState(Boolean(urlQuery));
  const [mobileSearchInput, setMobileSearchInput] = useState(urlQuery);
  const signedIn = Boolean(firebaseUser && isVerified);
  const displayName =
    profile?.displayName || firebaseUser?.displayName || 'Account';
  const { unreadCount } = useUnreadNotifications(
    signedIn ? (firebaseUser?.uid ?? null) : null,
  );
  const unreadBadge = formatUnreadBadge(unreadCount);

  useEffect(() => {
    setMobileSearchInput(urlQuery);
    if (urlQuery) setMobileSearchOpen(true);
  }, [urlQuery]);

  const handleMobileSearchSubmit = (e: FormEvent) => {
    e.preventDefault();
    const trimmed = mobileSearchInput.trim();
    const nextUrl = trimmed ? `/?q=${encodeURIComponent(trimmed)}` : '/';
    void navigate(nextUrl, { replace: location.pathname === '/' });
  };

  const handleNewPostClick = () => {
    if (!requireVerifiedAuth('Sign in to create a post')) return;
    void navigate('/', { state: { focusComposer: Date.now() } });
  };

  return (
    <div className="min-h-screen bg-bg-canvas text-text-primary">
      <Sidebar onNewPostClick={handleNewPostClick} unreadCount={unreadCount} />

      {/* Mobile top bar */}
      <header className="sticky top-0 z-20 border-b border-border-subtle bg-bg-canvas/85 px-4 backdrop-blur-md md:hidden">
        <div className="flex h-14 items-center justify-between gap-2">
          <Link to="/" aria-label="Chirp home">
            <Wordmark />
          </Link>
          <div className="flex items-center gap-2">
            <button
              type="button"
              aria-label="Toggle search"
              aria-expanded={mobileSearchOpen}
              onClick={() => setMobileSearchOpen(open => !open)}
              className="flex h-9 w-9 items-center justify-center rounded-lg text-text-muted transition-colors hover:bg-bg-hover hover:text-text-primary"
            >
              <Icon name="search" size={17} />
            </button>
            {signedIn && (
              <Link
                to="/notifications"
                aria-label={
                  unreadCount > 0
                    ? `${unreadCount} unread notifications`
                    : 'Notifications'
                }
                className={`relative flex h-9 w-9 items-center justify-center rounded-lg transition-colors hover:bg-bg-hover hover:text-text-primary ${
                  location.pathname === '/notifications'
                    ? 'bg-bg-hover text-accent-primary'
                    : 'text-text-muted'
                }`}
              >
                <Icon
                  name="bell"
                  size={17}
                  className={
                    unreadBadge || location.pathname === '/notifications'
                      ? 'text-accent-primary'
                      : undefined
                  }
                />
                {unreadBadge && (
                  <span className="absolute top-1 right-1 inline-flex min-w-4 items-center justify-center rounded-full bg-accent-primary px-1 text-[10px] leading-4 font-semibold text-white">
                    {unreadBadge}
                  </span>
                )}
              </Link>
            )}
            {signedIn && firebaseUser ? (
              <Link
                to={`/users/${firebaseUser.uid}`}
                aria-label="My profile"
                className="rounded-full"
              >
                <Avatar
                  src={viewerAvatar(profile, firebaseUser)}
                  name={displayName}
                  size="sm"
                />
              </Link>
            ) : (
              <AuthActions compact />
            )}
          </div>
        </div>
        {mobileSearchOpen && (
          <form onSubmit={handleMobileSearchSubmit} className="pb-3">
            <div className="relative">
              <Icon
                name="search"
                size={15}
                className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-text-muted"
              />
              <input
                type="search"
                name="q"
                aria-label="Search posts"
                placeholder="Search posts..."
                maxLength={100}
                value={mobileSearchInput}
                onChange={e => setMobileSearchInput(e.target.value)}
                className="h-9 w-full rounded-lg border border-border-subtle bg-bg-surface pr-8 pl-9 text-sm text-text-primary placeholder:text-text-muted focus:border-accent-primary/60 focus:outline-none"
              />
              {mobileSearchInput && (
                <button
                  type="button"
                  aria-label="Clear search"
                  onClick={() => {
                    setMobileSearchInput('');
                    void navigate('/', { replace: location.pathname === '/' });
                  }}
                  className="absolute top-1/2 right-2 flex h-5 w-5 -translate-y-1/2 items-center justify-center rounded text-text-muted hover:text-text-primary"
                >
                  <Icon name="x" size={13} />
                </button>
              )}
            </div>
          </form>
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
