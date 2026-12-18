import type { ReactNode } from 'react';

interface AlertProps {
  variant?: 'error' | 'success' | 'info';
  children: ReactNode;
  className?: string;
}

const VARIANT_CLASSES: Record<NonNullable<AlertProps['variant']>, string> = {
  error: 'border-danger/25 bg-danger-soft text-red-200',
  success: 'border-success/25 bg-success-soft text-emerald-200',
  info: 'border-border-subtle bg-bg-elevated text-text-secondary',
};

export function Alert({
  variant = 'info',
  children,
  className = '',
}: AlertProps) {
  return (
    <div
      role={variant === 'error' ? 'alert' : 'status'}
      className={`rounded-lg border px-3 py-2 text-[13px] leading-relaxed ${VARIANT_CLASSES[variant]} ${className}`}
    >
      {children}
    </div>
  );
}
