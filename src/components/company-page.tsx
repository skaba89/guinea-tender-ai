'use client';

import { useEffect, useId, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { ArrowLeft, CircleAlert } from 'lucide-react';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Label } from '@/components/ui/label';
import { Skeleton } from '@/components/ui/skeleton';
import { apiGet, errorMessage } from '@/lib/api-client';

type Company = { id: string; legalName: string };

export const fieldClass = 'h-9 w-full rounded-md border border-input bg-background px-3 text-sm shadow-xs outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:opacity-50';

export function ErrorNote({ message }: { message: string }) {
  if (!message) return null;
  return <Alert variant="destructive"><CircleAlert aria-hidden="true" /><AlertDescription>{message}</AlertDescription></Alert>;
}

/** Page frame of a company module: title, company choice, then the module for that company. */
export function CompanyPage({ title, description, children }: { title: string; description: string; children: (companyId: string) => ReactNode }) {
  const selectId = useId();
  const [companies, setCompanies] = useState<Company[] | null>(null);
  const [companyId, setCompanyId] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    const abort = new AbortController();
    apiGet<Company[]>('/api/companies', abort.signal)
      .then(list => { setCompanies(list); setCompanyId(list[0]?.id ?? ''); })
      .catch(reason => { if (!abort.signal.aborted) setError(errorMessage(reason)); });
    return () => abort.abort();
  }, []);

  return (
    <main className="mx-auto w-full max-w-6xl space-y-6 p-4 sm:p-8">
      <header className="flex flex-wrap items-end justify-between gap-4 border-b pb-6">
        <div className="space-y-2">
          <Link href="/workspace" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"><ArrowLeft className="size-4" aria-hidden="true" />Espace entreprise</Link>
          <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">{title}</h1>
          <p className="max-w-2xl text-sm text-muted-foreground">{description}</p>
        </div>
        {companies && companies.length > 0 && (
          <div className="w-full space-y-2 sm:w-64">
            <Label htmlFor={selectId}>Entreprise</Label>
            <select id={selectId} className={fieldClass} value={companyId} onChange={event => setCompanyId(event.target.value)}>
              {companies.map(company => <option key={company.id} value={company.id}>{company.legalName}</option>)}
            </select>
          </div>
        )}
      </header>
      <ErrorNote message={error} />
      {!companies && !error && <div role="status" aria-label="Chargement" className="space-y-3"><Skeleton className="h-10 w-full" /><Skeleton className="h-40 w-full" /></div>}
      {companies?.length === 0 && <p className="text-sm text-muted-foreground">Aucune entreprise. Créez d’abord votre entreprise dans l’espace entreprise.</p>}
      {/* The key drops all module state when the company changes. */}
      {companyId && <div key={companyId} className="space-y-6">{children(companyId)}</div>}
    </main>
  );
}
