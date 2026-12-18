import type { ReactNode } from 'react';

interface AlertProps {
  variant?: 'error' | 'success' | 'info';
  children: ReactNode;
  className?: string;
}

const VARIANT_CLASSES: Record<NonNullable<AlertProps['variant']>, string> = {
  error: 'border-danger/30 bg-danger-soft text-red-200',
  success: 'border-success/30 bg-success-soft text-emerald-200',
  info: 'border-accent-primary/30 bg-accent-primary-soft text-blue-200',
};

export function Alert({
  variant = 'info',
  children,
  className = '',
}: AlertProps) {
  return (
    <div
      role={variant === 'error' ? 'alert' : 'status'}
      aria-live="polite"
      className={`rounded-xl border px-3.5 py-2.5 text-sm leading-relaxed ${VARIANT_CLASSES[variant]} ${className}`}
    >
      {children}
    </div>
  );
}
