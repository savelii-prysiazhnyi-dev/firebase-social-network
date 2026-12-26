import type { ReactNode } from 'react';

export function TextLink({
  children,
  onClick,
}: {
  children: ReactNode;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="rounded font-medium text-text-primary underline decoration-text-muted underline-offset-4 transition-colors hover:decoration-text-primary"
    >
      {children}
    </button>
  );
}

export function SkipLink({ onClick }: { onClick: () => void }) {
  return (
    <div className="mt-5 text-center">
      <button
        type="button"
        onClick={onClick}
        className="rounded text-[13px] text-text-muted underline underline-offset-4 transition-colors hover:text-text-secondary"
      >
        Skip for now
      </button>
    </div>
  );
}
