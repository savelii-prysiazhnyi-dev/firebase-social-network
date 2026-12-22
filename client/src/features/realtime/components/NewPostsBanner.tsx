import { Icon } from '../../../components/ui/Icon';

interface NewPostsBannerProps {
  onRefresh: () => void;
}

export function NewPostsBanner({ onRefresh }: NewPostsBannerProps) {
  return (
    <div className="mb-4 flex justify-center">
      <button
        type="button"
        onClick={onRefresh}
        className="inline-flex items-center gap-2 rounded-full border border-accent-primary/40 bg-accent-primary-soft px-4 py-1.5 text-xs font-medium text-accent-primary shadow-sm transition-colors hover:bg-accent-primary hover:text-white"
      >
        <Icon name="refreshCw" size={13} />
        New posts available — Click to refresh
      </button>
    </div>
  );
}
