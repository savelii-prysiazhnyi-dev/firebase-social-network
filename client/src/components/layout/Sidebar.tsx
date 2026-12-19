import { Link, NavLink } from 'react-router-dom';
import { useAuth } from '../../features/auth/hooks';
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
          disabled
          aria-label="Search posts"
          title="Search is coming soon"
          placeholder="Search"
          className="h-9 w-full rounded-lg border border-border-subtle bg-bg-surface pr-3 pl-9 text-[13px] text-text-primary placeholder:text-text-muted disabled:cursor-not-allowed disabled:opacity-60"
        />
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
                {firebaseUser.email}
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
