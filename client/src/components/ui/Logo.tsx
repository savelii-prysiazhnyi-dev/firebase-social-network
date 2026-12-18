interface LogoMarkProps {
  size?: number;
  className?: string;
}

/** An open "c" with a dot in its mouth: the chirp. */
export function LogoMark({ size = 24, className }: LogoMarkProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
      focusable="false"
      className={className}
    >
      <path
        d="M16.5 6.64A7 7 0 1 0 16.5 17.36"
        stroke="currentColor"
        strokeWidth="2.4"
        strokeLinecap="round"
      />
      <circle cx="17.4" cy="12" r="2.1" className="fill-accent-primary" />
    </svg>
  );
}

export function Wordmark({ className = '' }: { className?: string }) {
  return (
    <span
      className={`inline-flex items-center gap-2 text-text-primary ${className}`}
    >
      <LogoMark size={22} />
      <span className="text-[15px] leading-none font-semibold tracking-tight">
        chirp
      </span>
    </span>
  );
}
