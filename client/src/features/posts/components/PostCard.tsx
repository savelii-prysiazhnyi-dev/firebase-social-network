import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Avatar } from '../../../components/ui/Avatar';
import { Icon } from '../../../components/ui/Icon';
import { useAuth } from '../../auth/hooks';
import { useTogglePostReaction } from '../../reactions/hooks';
import { useUserPresence } from '../../realtime/hooks';
import { formatRelativeTime } from '../lib/format-relative-time';
import type { Post, PostReactionType } from '../types';

interface PostCardProps {
  post: Post;
  detailView?: boolean;
  onEdit?: (post: Post) => void;
  onDelete?: (post: Post) => void;
}

export function PostCard({
  post,
  detailView = false,
  onEdit,
  onDelete,
}: PostCardProps) {
  const { firebaseUser, requireVerifiedAuth } = useAuth();
  const authorPresence = useUserPresence(post.author.uid);
  const toggleReaction = useTogglePostReaction();
  const [menuOpen, setMenuOpen] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [isTruncated, setIsTruncated] = useState(false);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const titleRef = useRef<HTMLHeadingElement | null>(null);
  const bodyRef = useRef<HTMLParagraphElement | null>(null);

  const isOwner = firebaseUser?.uid === post.authorId;
  const isEdited =
    Date.parse(post.updatedAt) - Date.parse(post.createdAt) > 1000;
  const shouldClamp = !detailView && !expanded;

  const handleReact = (clicked: PostReactionType) => {
    if (toggleReaction.isPending) return;
    if (!requireVerifiedAuth('Sign in to react to posts') || !firebaseUser)
      return;
    toggleReaction.mutate({ post, clicked, viewerUid: firebaseUser.uid });
  };

  useLayoutEffect(() => {
    if (detailView || expanded) return;

    const measure = () => {
      const titleEl = titleRef.current;
      const bodyEl = bodyRef.current;
      const titleOverflow = titleEl
        ? titleEl.scrollHeight > titleEl.clientHeight + 1
        : false;
      const bodyOverflow = bodyEl
        ? bodyEl.scrollHeight > bodyEl.clientHeight + 1
        : false;
      setIsTruncated(titleOverflow || bodyOverflow);
    };

    measure();

    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(measure);
    if (titleRef.current) observer.observe(titleRef.current);
    if (bodyRef.current) observer.observe(bodyRef.current);
    return () => observer.disconnect();
  }, [detailView, expanded, post.title, post.text]);

  useEffect(() => {
    if (!menuOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenuOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleKey);
    };
  }, [menuOpen]);

  const bodyContent = (
    <>
      <h2
        ref={titleRef}
        className={`break-words font-semibold text-text-primary ${
          detailView ? 'text-lg leading-snug' : 'text-[15px] leading-snug'
        } ${shouldClamp ? 'line-clamp-2' : ''}`}
      >
        {post.title}
      </h2>
      <p
        ref={bodyRef}
        className={`mt-1.5 text-sm leading-relaxed break-words whitespace-pre-wrap text-text-secondary ${
          shouldClamp ? 'line-clamp-4' : ''
        }`}
      >
        {post.text}
      </p>
    </>
  );

  return (
    <article className="surface overflow-hidden">
      {post.photoURL && (
        <div className="border-b border-border-subtle bg-bg-elevated">
          <img
            src={post.photoURL}
            alt={post.title}
            loading="lazy"
            referrerPolicy="no-referrer"
            className="aspect-video max-h-[420px] w-full object-cover"
          />
        </div>
      )}

      <div className="p-4 sm:p-5">
        <div className="mb-3 flex items-start justify-between gap-3">
          <Link
            to={`/users/${post.author.uid}`}
            className="group flex min-w-0 items-center gap-2.5"
          >
            <span className="relative inline-flex shrink-0">
              <Avatar
                src={post.author.photoURL}
                name={post.author.displayName}
                size="sm"
              />
              {authorPresence.state === 'online' && (
                <span
                  aria-label="Online"
                  title="Online"
                  className="absolute -right-0.5 -bottom-0.5 h-2.5 w-2.5 rounded-full bg-emerald-400 ring-2 ring-bg-surface"
                />
              )}
            </span>
            <div className="min-w-0">
              <p className="truncate text-sm font-medium text-text-primary group-hover:underline">
                {post.author.displayName}
              </p>
              <p className="flex items-center gap-1.5 text-xs text-text-muted">
                <time dateTime={post.createdAt}>
                  {formatRelativeTime(post.createdAt)}
                </time>
                {isEdited && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>Edited</span>
                  </>
                )}
              </p>
            </div>
          </Link>

          {isOwner && (onEdit || onDelete) && (
            <div ref={menuRef} className="relative">
              <button
                type="button"
                aria-label="Post options"
                aria-expanded={menuOpen}
                aria-haspopup="menu"
                onClick={() => setMenuOpen(open => !open)}
                className="flex h-8 w-8 items-center justify-center rounded-lg text-text-muted transition-colors hover:bg-bg-hover hover:text-text-primary"
              >
                <Icon name="moreHorizontal" size={16} />
              </button>

              {menuOpen && (
                <div
                  role="menu"
                  className="absolute right-0 z-10 mt-1 w-40 rounded-lg border border-border-strong bg-bg-elevated p-1 shadow-xl"
                >
                  {onEdit && (
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setMenuOpen(false);
                        onEdit(post);
                      }}
                      className="flex w-full items-center gap-2 rounded-md px-2.5 py-2 text-left text-[13px] text-text-primary transition-colors hover:bg-bg-hover"
                    >
                      <Icon
                        name="pencil"
                        size={14}
                        className="text-text-muted"
                      />
                      Edit post
                    </button>
                  )}
                  {onDelete && (
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setMenuOpen(false);
                        onDelete(post);
                      }}
                      className="flex w-full items-center gap-2 rounded-md px-2.5 py-2 text-left text-[13px] text-red-400 transition-colors hover:bg-danger-soft"
                    >
                      <Icon name="trash" size={14} />
                      Delete post
                    </button>
                  )}
                </div>
              )}
            </div>
          )}
        </div>

        {detailView ? (
          <div>{bodyContent}</div>
        ) : (
          <>
            <Link
              to={`/posts/${post.id}`}
              className="block rounded-lg transition-opacity hover:opacity-90"
            >
              {bodyContent}
            </Link>
            {(isTruncated || expanded) && (
              <button
                type="button"
                onClick={() => setExpanded(prev => !prev)}
                className="mt-1.5 text-xs font-medium text-accent-primary transition-colors hover:text-accent-primary-hover"
              >
                {expanded ? 'Show less' : 'Read more'}
              </button>
            )}
          </>
        )}

        <div className="mt-4 flex items-center gap-1.5 border-t border-border-subtle pt-3">
          <button
            type="button"
            disabled={toggleReaction.isPending}
            aria-pressed={post.myReaction === 'like'}
            aria-label={
              post.myReaction === 'like'
                ? `Remove like (${post.likesCount})`
                : `Like post (${post.likesCount})`
            }
            onClick={() => handleReact('like')}
            className={`inline-flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-xs font-medium transition-colors disabled:opacity-60 ${
              post.myReaction === 'like'
                ? 'bg-accent-primary-soft text-accent-primary'
                : 'text-text-muted hover:bg-bg-hover hover:text-text-primary'
            }`}
          >
            <Icon name="thumbsUp" size={14} />
            <span>{post.likesCount}</span>
          </button>
          <button
            type="button"
            disabled={toggleReaction.isPending}
            aria-pressed={post.myReaction === 'dislike'}
            aria-label={
              post.myReaction === 'dislike'
                ? `Remove dislike (${post.dislikesCount})`
                : `Dislike post (${post.dislikesCount})`
            }
            onClick={() => handleReact('dislike')}
            className={`inline-flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-xs font-medium transition-colors disabled:opacity-60 ${
              post.myReaction === 'dislike'
                ? 'bg-reaction-dislike-soft text-reaction-dislike'
                : 'text-text-muted hover:bg-bg-hover hover:text-text-primary'
            }`}
          >
            <Icon name="thumbsDown" size={14} />
            <span>{post.dislikesCount}</span>
          </button>
          <Link
            to={`/posts/${post.id}`}
            aria-label={`${post.commentsCount} comments`}
            className="inline-flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-xs font-medium text-text-muted transition-colors hover:bg-bg-hover hover:text-text-primary"
          >
            <Icon name="message" size={14} />
            <span>{post.commentsCount}</span>
          </Link>
        </div>
      </div>
    </article>
  );
}
