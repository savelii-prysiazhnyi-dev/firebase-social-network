import { useEffect, useRef, useState } from 'react';
import {
  Link,
  NavLink,
  useLocation,
  useNavigate,
  useSearchParams,
} from 'react-router-dom';
import { useAuth } from '../../features/auth/hooks';
import { useUnreadNotifications } from '../../features/realtime/hooks';
import { formatUnreadBadge } from '../../features/realtime/lib/realtime-helpers';
import { useDebounce } from '../../hooks/useDebounce';
import { Avatar } from '../ui/Avatar';
import { Button } from '../ui/Button';
import { Icon, type IconName } from '../ui/Icon';
import { Wordmark } from '../ui/Logo';

interface SidebarProps {
  onNewPostClick: () => void;
}

const ITEM =
  'group flex h-9 items-center gap-2.5 rounded-lg px-2.5 text-sm font-medium transition-colors';
const ITEM_IDLE =
  'text-text-secondary hover:bg-bg-hover hover:text-text-primary';
const ITEM_ACTIVE = 'bg-bg-hover text-text-primary';

function NavIcon({ name, active }: { name: IconName; active: boolean }) {
  return (
    <Icon
      name={name}
      size={17}
      className={active ? 'text-accent-primary' : 'text-text-muted'}
    />
  );
}

export function Sidebar({ onNewPostClick }: SidebarProps) {
  const {
    firebaseUser,
    profile,
    isVerified,
    openAuthModal,
    requireVerifiedAuth,
  } = useAuth();
  const signedIn = Boolean(firebaseUser && isVerified);
  const displayName =
    profile?.displayName || firebaseUser?.displayName || 'Account';
  const { unreadCount } = useUnreadNotifications(
    signedIn ? (firebaseUser?.uid ?? null) : null,
  );
  const unreadBadge = formatUnreadBadge(unreadCount);

  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const urlQuery = searchParams.get('q') ?? '';
  const [searchInput, setSearchInput] = useState(urlQuery);
  const debouncedSearch = useDebounce(searchInput, 250);
  const isUserEditRef = useRef(false);

  useEffect(() => {
    isUserEditRef.current = false;
    setSearchInput(urlQuery);
  }, [urlQuery]);

  useEffect(() => {
    if (!isUserEditRef.current) return;
    const trimmed = debouncedSearch.trim();
    if (trimmed === urlQuery) {
      isUserEditRef.current = false;
      return;
    }
    isUserEditRef.current = false;
    if (!trimmed && location.pathname !== '/') return;
    const nextUrl = trimmed ? `/?q=${encodeURIComponent(trimmed)}` : '/';
    void navigate(nextUrl, { replace: location.pathname === '/' });
  }, [debouncedSearch, urlQuery, location.pathname, navigate]);

  return (
    <aside
      aria-label="Primary"
      className="fixed inset-y-0 left-0 z-30 hidden w-[232px] flex-col border-r border-border-subtle bg-bg-sidebar px-3 py-4 md:flex"
    >
      <Link
        to="/"
        className="mb-5 rounded-lg px-2.5 py-1.5"
        aria-label="Chirp home"
      >
        <Wordmark />
      </Link>

      <div className="relative mb-4">
        <Icon
          name="search"
          size={15}
          className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-text-muted"
        />
        <input
          type="search"
          aria-label="Search posts"
          placeholder="Search posts"
          maxLength={100}
          value={searchInput}
          onChange={e => {
            isUserEditRef.current = true;
            setSearchInput(e.target.value);
          }}
          className="h-9 w-full rounded-lg border border-border-subtle bg-bg-surface pr-8 pl-9 text-[13px] text-text-primary placeholder:text-text-muted transition-colors hover:border-border-strong focus:border-accent-primary/60 focus:ring-3 focus:ring-accent-primary/15 focus:outline-none"
        />
        {searchInput && (
          <button
            type="button"
            aria-label="Clear search"
            onClick={() => {
              isUserEditRef.current = false;
              setSearchInput('');
              if (location.pathname === '/') {
                void navigate('/', { replace: true });
              }
            }}
            className="absolute top-1/2 right-2 flex h-5 w-5 -translate-y-1/2 items-center justify-center rounded text-text-muted transition-colors hover:text-text-primary"
          >
            <Icon name="x" size={13} />
          </button>
        )}
      </div>

      <nav aria-label="Main" className="flex-1 space-y-0.5">
        <NavLink
          to="/"
          end
          className={({ isActive }) =>
            `${ITEM} ${isActive ? ITEM_ACTIVE : ITEM_IDLE}`
          }
        >
          {({ isActive }) => (
            <>
              <NavIcon name="home" active={isActive} />
              Feed
            </>
          )}
        </NavLink>

        {signedIn ? (
          <NavLink
            to="/my-posts"
            className={({ isActive }) =>
              `${ITEM} ${isActive ? ITEM_ACTIVE : ITEM_IDLE}`
            }
          >
            {({ isActive }) => (
              <>
                <NavIcon name="fileText" active={isActive} />
                My Posts
              </>
            )}
          </NavLink>
        ) : (
          <button
            type="button"
            onClick={() => requireVerifiedAuth('Sign in to view your posts')}
            className={`${ITEM} ${ITEM_IDLE} w-full`}
          >
            <NavIcon name="fileText" active={false} />
            My Posts
          </button>
        )}

        {signedIn && firebaseUser ? (
          <NavLink
            to={`/users/${firebaseUser.uid}`}
            className={({ isActive }) =>
              `${ITEM} ${isActive ? ITEM_ACTIVE : ITEM_IDLE}`
            }
          >
            {({ isActive }) => (
              <>
                <NavIcon name="user" active={isActive} />
                Profile
              </>
            )}
          </NavLink>
        ) : (
          <button
            type="button"
            onClick={() => requireVerifiedAuth('Sign in to view your profile')}
            className={`${ITEM} ${ITEM_IDLE} w-full`}
          >
            <NavIcon name="user" active={false} />
            Profile
          </button>
        )}

        {signedIn && (
          <NavLink
            to="/notifications"
            className={({ isActive }) =>
              `${ITEM} ${isActive ? ITEM_ACTIVE : ITEM_IDLE} justify-between`
            }
          >
            {({ isActive }) => (
              <>
                <span className="flex items-center gap-2.5">
                  <NavIcon
                    name="bell"
                    active={isActive || Boolean(unreadBadge)}
                  />
                  Notifications
                </span>
                {unreadBadge && (
                  <span
                    aria-label={`${unreadCount} unread notifications`}
                    className="inline-flex min-w-5 items-center justify-center rounded-full bg-accent-primary px-1.5 py-0.5 text-[11px] leading-none font-semibold text-white"
                  >
                    {unreadBadge}
                  </span>
                )}
              </>
            )}
          </NavLink>
        )}

        {signedIn && (
          <NavLink
            to="/settings"
            className={({ isActive }) =>
              `${ITEM} ${isActive ? ITEM_ACTIVE : ITEM_IDLE}`
            }
          >
            {({ isActive }) => (
              <>
                <NavIcon name="sliders" active={isActive} />
                Settings
              </>
            )}
          </NavLink>
        )}
      </nav>

      <Button
        variant="primary"
        fullWidth
        icon={<Icon name="plus" size={16} />}
        onClick={onNewPostClick}
        className="mb-4"
      >
        New post
      </Button>

      <div className="border-t border-border-subtle pt-3">
        {signedIn && firebaseUser ? (
          <Link
            to={`/users/${firebaseUser.uid}`}
            className="flex items-center gap-2.5 rounded-lg p-1.5 transition-colors hover:bg-bg-hover"
          >
            <Avatar
              src={profile?.photoURL ?? firebaseUser.photoURL}
              name={displayName}
              size="sm"
            />
            <span className="min-w-0">
              <span className="block truncate text-[13px] leading-tight font-medium text-text-primary">
                {displayName}
              </span>
              <span className="block truncate text-xs leading-tight text-text-muted">
                {firebaseUser.email ?? firebaseUser.phoneNumber}
              </span>
            </span>
          </Link>
        ) : (
          <div className="flex items-center justify-between gap-2 p-1.5">
            <span className="text-[13px] text-text-muted">
              Browsing as guest
            </span>
            <button
              type="button"
              onClick={() =>
                openAuthModal(firebaseUser ? 'verify-email' : 'sign-in')
              }
              className="rounded-md px-1.5 py-0.5 text-[13px] font-medium text-text-primary underline decoration-text-muted underline-offset-4 transition-colors hover:decoration-text-primary"
            >
              {firebaseUser ? 'Verify' : 'Sign in'}
            </button>
          </div>
        )}
      </div>
    </aside>
  );
}
