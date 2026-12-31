import { PlatinumMarkIcon } from '@/components/icons/platinum-mark-icon';
import { cn } from '@/lib/utils';

/** Brand mark with a soft breathe for route loading skeletons. */
export function LoadingMark({ className }: { className?: string }) {
  return (
    <div className={cn('flex justify-center', className)} aria-hidden="true">
      <PlatinumMarkIcon className="loading-mark h-12 w-12" />
    </div>
  );
}
