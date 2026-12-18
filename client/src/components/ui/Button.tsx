import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { Spinner } from './Spinner';

type Variant =
  'primary' | 'secondary' | 'ghost' | 'inverse' | 'danger' | 'danger-solid';

type Size = 'sm' | 'md';

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  size?: Size;
  loading?: boolean;
  fullWidth?: boolean;
  icon?: ReactNode;
}

const BASE =
  'inline-flex items-center justify-center gap-2 rounded-lg font-medium whitespace-nowrap transition-colors select-none disabled:pointer-events-none disabled:opacity-50';

const SIZES: Record<Size, string> = {
  sm: 'h-8 px-3 text-[13px]',
  md: 'h-10 px-4 text-sm [@media(pointer:coarse)]:min-h-11',
};

const VARIANTS: Record<Variant, string> = {
  primary: 'bg-accent-primary text-white hover:bg-accent-primary-hover',
  secondary:
    'border border-border-subtle bg-bg-elevated text-text-primary hover:border-border-strong hover:bg-bg-hover',
  ghost: 'text-text-secondary hover:bg-bg-hover hover:text-text-primary',
  inverse: 'bg-text-primary text-bg-canvas hover:bg-white',
  danger:
    'border border-danger/30 bg-danger-soft text-red-300 hover:bg-danger/20',
  'danger-solid': 'bg-danger text-white hover:bg-red-600',
};

export function Button({
  variant = 'secondary',
  size = 'md',
  loading = false,
  fullWidth = false,
  icon,
  className = '',
  children,
  disabled,
  type = 'button',
  ...rest
}: ButtonProps) {
  return (
    <button
      type={type}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={`${BASE} ${SIZES[size]} ${VARIANTS[variant]} ${fullWidth ? 'w-full' : ''} ${className}`}
      {...rest}
    >
      {loading ? <Spinner size="sm" label="Working" /> : icon}
      {children}
    </button>
  );
}
