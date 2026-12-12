'use client';

import type { ComponentProps, ReactNode } from 'react';
import { AlertCircle, Loader2 } from 'lucide-react';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { useCompany } from '@/components/company-context';
import { PageHeader, WorkspacePage } from '@/components/workspace-ui';
import { errorText } from '@/lib/client-api';
import { cn } from '@/lib/utils';

export function NativeSelect({ className, ...props }: ComponentProps<'select'>) {
  return <select className={cn('border-input bg-background focus-visible:border-ring focus-visible:ring-ring/50 h-9 w-full rounded-md border px-3 text-sm shadow-xs outline-none focus-visible:ring-[3px] disabled:opacity-50', className)} {...props} />;
}

export function Loading({ label = 'Chargement…' }: { label?: string }) {
  return <p role="status" className="text-muted-foreground flex items-center gap-2 py-6 text-sm"><Loader2 className="size-4 animate-spin" aria-hidden="true" />{label}</p>;
}

export function ErrorMessage({ error, retry }: { error: unknown; retry?: () => void }) {
  return (
    <Alert variant="destructive">
      <AlertCircle aria-hidden="true" />
      <AlertDescription className="flex flex-wrap items-center gap-3">
        {errorText(error)}
        {retry && <Button type="button" size="sm" variant="outline" onClick={retry}>Réessayer</Button>}
      </AlertDescription>
    </Alert>
  );
}

/** Frame of a company page. The company is the one selected in the workspace bar. */
export function CompanyPage({ title, description, children }: { title: string; description: string; children: (companyId: string) => ReactNode }) {
  const { companyId } = useCompany();
  return (
    <WorkspacePage>
      <PageHeader title={title} description={description} />
      {children(companyId)}
    </WorkspacePage>
  );
}
