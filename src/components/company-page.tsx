'use client';

import { useState, type ComponentProps, type ReactNode } from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { AlertCircle, ArrowLeft, Loader2 } from 'lucide-react';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { api, errorText } from '@/lib/client-api';
import { cn } from '@/lib/utils';

type Company = { id: string; legalName: string };
const STORAGE_KEY = 'tender360-company';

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

/** Frame of a company page: heading, choice of the company, then the content for that company. */
export function CompanyPage({ title, description, children }: { title: string; description: string; children: (companyId: string) => ReactNode }) {
  const companies = useQuery({ queryKey: ['companies'], queryFn: ({ signal }) => api<Company[]>('/api/companies', { signal }) });
  // Read once, in the browser only; nothing is rendered from it before the companies are loaded.
  const [chosen, setChosen] = useState(() => typeof window === 'undefined' ? '' : window.localStorage.getItem(STORAGE_KEY) ?? '');
  const companyId = companies.data?.find(company => company.id === chosen)?.id ?? companies.data?.[0]?.id ?? '';

  return (
    <main className="bg-muted/30 min-h-screen">
      <div className="mx-auto max-w-6xl space-y-6 p-4 sm:p-8">
        <header className="flex flex-wrap items-end justify-between gap-4">
          <div className="min-w-0 space-y-1">
            <Link href="/workspace" className="text-muted-foreground hover:text-foreground inline-flex items-center gap-1 text-sm"><ArrowLeft className="size-4" aria-hidden="true" />Espace entreprise</Link>
            <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">{title}</h1>
            <p className="text-muted-foreground max-w-2xl text-sm">{description}</p>
          </div>
          {companyId && (
            <div className="w-full space-y-1 sm:w-64">
              <Label htmlFor="company-choice">Entreprise</Label>
              <NativeSelect id="company-choice" value={companyId} onChange={event => { setChosen(event.target.value); window.localStorage.setItem(STORAGE_KEY, event.target.value); }}>
                {companies.data?.map(company => <option key={company.id} value={company.id}>{company.legalName}</option>)}
              </NativeSelect>
            </div>
          )}
        </header>
        {companies.isPending ? <Loading /> : companies.isError ? <ErrorMessage error={companies.error} retry={() => companies.refetch()} />
          : companyId ? <div key={companyId}>{children(companyId)}</div>
            : <p className="text-sm">Aucune entreprise n’est associée à votre compte. Créez-en une depuis l’espace entreprise ou demandez une invitation.</p>}
      </div>
    </main>
  );
}
