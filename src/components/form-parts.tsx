import { ErrorState } from '@/components/workspace-ui';
import { errorMessage } from '@/lib/api-client';

/** Native select and inputs that match ui/input. */
export const fieldClass = 'h-9 w-full rounded-md border border-input bg-background px-3 text-sm focus-visible:outline-2 focus-visible:outline-ring disabled:opacity-60';

export function FormError({ message }: { message: string | null }) {
  return message ? <p role="alert" className="text-sm text-destructive">{message}</p> : null;
}

export function QueryError({ error, retry }: { error: unknown; retry: () => unknown }) {
  return <ErrorState message={errorMessage(error)} onRetry={() => void retry()} />;
}
