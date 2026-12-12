import { cn } from '@/lib/utils';

/** DSIG mark with the product name. The mark is white and gold: dark backgrounds only. */
export function Brand({ className }: { className?: string }) {
  return (
    <span className={cn('flex items-center gap-3 text-white', className)}>
      <img src="/dsig-mark.svg" alt="DSIG" width={77} height={28} className="h-7 w-auto shrink-0" />
      <span aria-hidden="true" className="h-6 w-px bg-white/25" />
      <span className="text-base font-semibold tracking-tight whitespace-nowrap">Tender360 Africa</span>
    </span>
  );
}
