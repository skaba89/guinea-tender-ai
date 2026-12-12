'use client';
import { ErrorState, PageHeader, WorkspacePage } from '@/components/workspace-ui';

/** Shared body of the error.tsx files. The cause stays in the server log. */
export function RouteError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <WorkspacePage>
      <PageHeader title="Cette page n’a pas pu s’afficher" />
      <ErrorState message="Le service n’a pas répondu. Vos données enregistrées ne sont pas modifiées." onRetry={reset} />
    </WorkspacePage>
  );
}
