import type { ReactNode } from 'react';

export function SettingsSection({
  title,
  description,
  children,
  tone = 'default',
}: {
  title: string;
  description?: string;
  children: ReactNode;
  tone?: 'default' | 'danger';
}) {
  return (
    <section
      className={`surface p-5 ${tone === 'danger' ? 'border-danger/20' : ''}`}
    >
      <h2 className="text-sm font-semibold">{title}</h2>
      {description && (
        <p className="mt-0.5 text-[13px] text-text-muted">{description}</p>
      )}
      <div className="mt-4">{children}</div>
    </section>
  );
}
