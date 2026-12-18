import { Link, NavLink, useNavigate } from 'react-router-dom';
import { useAuth } from '../../features/auth/hooks';
import { Avatar } from '../ui/Avatar';

interface SidebarProps {
  onNewPostClick: () => void;
}

const navItemBase =
  'flex min-h-10 items-center gap-3 rounded-xl px-3 py-2 text-sm font-medium transition focus-visible:ring-2 focus-visible:ring-accent-primary focus-visible:outline-none';

export function Sidebar({ onNewPostClick }: SidebarProps) {
  const { firebaseUser, profile, isVerified, requireVerifiedAuth } = useAuth();
  const navigate = useNavigate();

  const handleMyProfileClick = () => {
    if (!requireVerifiedAuth('Sign in to view your profile')) return;
    if (firebaseUser) {
      void navigate(`/users/${firebaseUser.uid}`);
    }
  };

  return (
    <aside
      aria-label="Primary navigation"
      className="fixed inset-y-0 left-0 z-30 hidden w-60 flex-col border-r border-border-subtle bg-bg-sidebar px-3.5 py-4 md:flex"
    >
      {/* Brand */}
      <Link
        to="/"
        className="mb-4 flex items-center gap-2.5 px-2 py-1 focus-visible:outline-none"
      >
        <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-accent-primary text-sm font-bold text-white">
          C
        </span>
        <span className="text-base font-semibold tracking-tight text-text-primary">
          Chirp
        </span>
      </Link>

      {/* Search (wired to feed search in Phase 5) */}
      <div className="mb-4">
        <label htmlFor="sidebar-search" className="sr-only">
          Search posts
        </label>
        <input
          id="sidebar-search"
          type="search"
          placeholder="Search posts..."
          disabled
          title="Post search launches in Phase 5"
          className="w-full cursor-not-allowed rounded-xl border border-border-subtle bg-bg-elevated px-3 py-2 text-xs text-text-secondary placeholder:text-text-muted opacity-75"
        />
      </div>

      {/* Nav links */}
      <nav className="flex-1 space-y-1">
        <NavLink
          to="/"
          end
          className={({ isActive }) =>
            `${navItemBase} ${
              isActive
                ? 'bg-accent-primary-soft text-accent-primary'
                : 'text-text-secondary hover:bg-bg-hover hover:text-text-primary'
            }`
          }
        >
          <span>Feed</span>
        </NavLink>

        <button
          type="button"
          onClick={handleMyProfileClick}
          className={`${navItemBase} w-full text-left text-text-secondary hover:bg-bg-hover hover:text-text-primary`}
        >
          <span>My Profile</span>
        </button>
      </nav>

      {/* Primary blue CTA (Alloy-style) */}
      <button
        type="button"
        onClick={onNewPostClick}
        className="mb-4 flex min-h-11 w-full items-center justify-center gap-1.5 rounded-xl bg-accent-primary px-4 py-2.5 text-sm font-medium text-white transition hover:bg-accent-primary-hover focus-visible:ring-2 focus-visible:ring-accent-primary focus-visible:outline-none"
      >
        <span>New Post</span>
        <span aria-hidden="true" className="text-base leading-none">
          +
        </span>
      </button>

      {/* Footer user bar (Alloy bottom-left style) */}
      {firebaseUser && isVerified ? (
        <div className="flex items-center justify-between gap-2 border-t border-border-subtle pt-3">
          <Link
            to={`/users/${firebaseUser.uid}`}
            className="flex min-w-0 items-center gap-2.5 rounded-lg p-1 transition hover:bg-bg-hover focus-visible:ring-2 focus-visible:ring-accent-primary focus-visible:outline-none"
          >
            <Avatar
              src={profile?.photoURL ?? firebaseUser.photoURL}
              name={profile?.displayName || firebaseUser.displayName || 'User'}
              size="sm"
            />
            <span className="truncate text-sm font-medium text-text-primary">
              {profile?.displayName || firebaseUser.displayName || 'Account'}
            </span>
          </Link>
          <Link
            to="/settings"
            aria-label="Account settings"
            title="Account settings"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-text-secondary transition hover:bg-bg-hover hover:text-text-primary focus-visible:ring-2 focus-visible:ring-accent-primary focus-visible:outline-none"
          >
            ⚙
          </Link>
        </div>
      ) : (
        <div className="border-t border-border-subtle pt-3 text-xs text-text-muted">
          Browsing as guest
        </div>
      )}
    </aside>
  );
}
