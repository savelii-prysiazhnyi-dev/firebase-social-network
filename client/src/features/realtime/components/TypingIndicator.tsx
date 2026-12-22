import { formatTypingLabel } from '../lib/realtime-helpers';

interface TypingIndicatorProps {
  names: string[];
}

export function TypingIndicator({ names }: TypingIndicatorProps) {
  const label = formatTypingLabel(names);
  if (!label) return null;

  return (
    <p
      role="status"
      aria-live="polite"
      className="mb-3 flex items-center gap-2 text-xs text-text-muted"
    >
      <span
        aria-hidden="true"
        className="inline-flex h-2 w-2 animate-pulse rounded-full bg-accent-primary"
      />
      <span>{label}</span>
    </p>
  );
}
