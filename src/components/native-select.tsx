import { cn } from '@/lib/utils';

/** Browser select with the look of ui/input: it belongs to a form and opens the phone's own picker. */
export function NativeSelect({ className, ...props }: React.ComponentProps<'select'>) {
  return <select className={cn('h-9 w-full rounded-md border border-input bg-background px-3 text-sm shadow-xs outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:opacity-50', className)} {...props} />;
}
