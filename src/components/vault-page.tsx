'use client';

import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Archive, ArchiveRestore, CalendarClock, Download, FileLock2, History, Pencil, RefreshCw, Upload } from 'lucide-react';
import { useCompany } from '@/components/company-context';
import { VaultDocumentDialog, type VaultDialog } from '@/components/vault-document-dialog';
import { VaultRequirements } from '@/components/vault-requirements';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { EmptyState, ErrorState, LoadingState, PageHeader, WorkspacePage } from '@/components/workspace-ui';
import { api, errorMessage } from '@/lib/api-client';
import { downloadFile } from '@/lib/file-transfer';
import { vaultKinds, type VaultKind } from '@/lib/vault-kinds';

type Version = { version: number; fileName: string; mediaType: string; sizeBytes: number; sha256: string; createdAt: string };
export type VaultDocument = {
  id: string; kind: VaultKind; label: string; reference: string | null; issuedOn: string | null; expiresOn: string | null;
  reusable: boolean; currentVersion: number; archivedAt: string | null; updatedAt: string; versions: Version[];
  validity: { status: keyof typeof validityLabels; remainingDays: number | null };
};

const validityLabels = {
  valid: 'Valide', expiring: 'Expire bientôt', expired: 'Expirée', expiry_unknown: 'Expiration non renseignée', not_yet_valid: 'Pas encore valide',
};
const validityStyles: Record<keyof typeof validityLabels, string> = {
  valid: 'border-emerald-300 bg-emerald-50 text-emerald-800', expiring: 'border-amber-300 bg-amber-50 text-amber-900',
  expired: 'border-red-300 bg-red-50 text-red-800', expiry_unknown: 'text-muted-foreground', not_yet_valid: 'border-amber-300 bg-amber-50 text-amber-900',
};
const formatDay = (value: string | null) => value ? value.split('-').reverse().join('/') : 'non renseignée';
const formatSize = (bytes: number) => bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} Ko` : `${(bytes / 1024 / 1024).toFixed(1).replace('.', ',')} Mo`;

export function VaultPage() {
  const { companyId, can } = useCompany();
  const queryClient = useQueryClient();
  const [archived, setArchived] = useState(false);
  const [dialog, setDialog] = useState<VaultDialog | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busyId, setBusyId] = useState('');
  const canWrite = can('vault:write');
  const query = useQuery({
    queryKey: ['vault', companyId, archived], enabled: can('vault:read'),
    queryFn: ({ signal }) => api<{ documents: VaultDocument[] }>(`/api/vault/documents?companyId=${encodeURIComponent(companyId)}&archived=${archived}`, { signal }),
  });
  const documents = query.data?.documents, reload = () => queryClient.invalidateQueries({ queryKey: ['vault', companyId] });

  async function run(documentId: string, work: () => Promise<unknown>, done: string) {
    if (busyId) return;
    setBusyId(documentId); setError(''); setNotice('');
    try { await work(); setNotice(done); } catch (reason) { setError(errorMessage(reason)); }
    finally { setBusyId(''); }
  }
  const download = (document: VaultDocument, version: number) => run(document.id, () => downloadFile(`/api/vault/documents/download?companyId=${encodeURIComponent(companyId)}&documentId=${document.id}&version=${version}`), 'Téléchargement enregistré dans le journal d’audit.');
  const toggleArchive = (document: VaultDocument) => run(document.id, async () => {
    await api('/api/vault/documents', { method: 'PATCH', body: { action: archived ? 'unarchive' : 'archive', companyId, documentId: document.id, expectedUpdatedAt: document.updatedAt } });
    await reload();
  }, archived ? 'Pièce remise en service.' : 'Pièce archivée. Elle reste consultable dans les archives.');

  if (!can('vault:read')) return (
    <WorkspacePage><PageHeader title="Coffre administratif" /><EmptyState icon={FileLock2} title="Accès réservé">Votre rôle ne donne pas accès aux pièces administratives.</EmptyState></WorkspacePage>
  );
  return (
    <WorkspacePage>
      <PageHeader title="Coffre administratif" description="Pièces et justificatifs de l’entreprise, chiffrés et versionnés. Chaque dépôt et chaque téléchargement est inscrit au journal d’audit."
        actions={canWrite && <Button onClick={() => setDialog({ mode: 'deposit' })}><Upload aria-hidden="true" />Déposer une pièce</Button>} />
      <div role="group" aria-label="Pièces affichées" className="flex gap-2">
        <Button size="sm" variant={archived ? 'outline' : 'secondary'} aria-pressed={!archived} onClick={() => setArchived(false)}>En service</Button>
        <Button size="sm" variant={archived ? 'secondary' : 'outline'} aria-pressed={archived} onClick={() => setArchived(true)}>Archives</Button>
      </div>
      {error && <ErrorState message={error} />}
      {query.isError && <ErrorState message={errorMessage(query.error)} onRetry={() => void query.refetch()} />}
      <p role="status" className="text-sm text-muted-foreground empty:hidden">{notice}</p>
      {documents && !archived && <ExpiryAlert documents={documents} />}
      {query.isPending && <LoadingState label="Chargement des pièces…" />}
      {documents?.length === 0 && (
        <EmptyState icon={FileLock2} title={archived ? 'Aucune pièce archivée' : 'Le coffre est vide'}>
          {!archived && (canWrite ? 'Déposez le RCCM, le NIF et les attestations de l’entreprise.' : 'Votre rôle permet de consulter les pièces, pas d’en déposer.')}
        </EmptyState>
      )}
      <ul className="space-y-3">
        {documents?.map(document => (
          <li key={document.id} className="rounded-lg border bg-card p-4 sm:p-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0 space-y-1">
                <p className="text-xs text-muted-foreground">{vaultKinds[document.kind] ?? document.kind}</p>
                <h2 className="font-semibold break-words">{document.label}</h2>
                <p className="text-sm text-muted-foreground break-words">
                  {document.reference && <>N° {document.reference} · </>}Émission : {formatDay(document.issuedOn)} · Expiration : {formatDay(document.expiresOn)}
                </p>
                {!document.reusable && <p className="text-xs text-muted-foreground">Réservée à un seul dossier</p>}
              </div>
              <Badge variant="outline" className={validityStyles[document.validity.status]}>
                {validityLabels[document.validity.status]}{document.validity.status === 'expiring' && ` (${document.validity.remainingDays} j)`}
              </Badge>
            </div>
            <div className="mt-4 flex flex-wrap gap-2">
              <Button size="sm" variant="outline" disabled={busyId !== ''} onClick={() => download(document, document.currentVersion)}><Download aria-hidden="true" />Télécharger</Button>
              {canWrite && !archived && <>
                <Button size="sm" variant="outline" disabled={busyId !== ''} onClick={() => setDialog({ mode: 'replace', document })}><RefreshCw aria-hidden="true" />Nouvelle version</Button>
                <Button size="sm" variant="outline" disabled={busyId !== ''} onClick={() => setDialog({ mode: 'describe', document })}><Pencil aria-hidden="true" />Modifier</Button>
              </>}
              {canWrite && <Button size="sm" variant="outline" disabled={busyId !== ''} onClick={() => toggleArchive(document)}>{archived ? <ArchiveRestore aria-hidden="true" /> : <Archive aria-hidden="true" />}{archived ? 'Remettre en service' : 'Archiver'}</Button>}
            </div>
            <details className="mt-4 text-sm">
              <summary className="inline-flex cursor-pointer items-center gap-1 text-muted-foreground"><History className="size-4" aria-hidden="true" />Versions ({document.versions.length})</summary>
              <ul className="mt-2 divide-y rounded-md border">
                {document.versions.map(version => (
                  <li key={version.version} className="flex flex-wrap items-center justify-between gap-2 p-3">
                    <div className="min-w-0">
                      <p className="break-all">Version {version.version} — {version.fileName}</p>
                      <p className="text-xs text-muted-foreground break-all">{formatSize(version.sizeBytes)} · déposée le {new Date(version.createdAt).toLocaleDateString('fr-FR')} · SHA-256 {version.sha256}</p>
                    </div>
                    <Button size="sm" variant="ghost" disabled={busyId !== ''} aria-label={`Télécharger la version ${version.version} de ${document.label}`} onClick={() => download(document, version.version)}><Download aria-hidden="true" /></Button>
                  </li>
                ))}
              </ul>
            </details>
          </li>
        ))}
      </ul>
      {documents && !archived && <VaultRequirements companyId={companyId} />}
      {dialog && <VaultDocumentDialog companyId={companyId} dialog={dialog} onClose={() => setDialog(null)} onSaved={message => { setDialog(null); setNotice(message); void reload(); }} />}
    </WorkspacePage>
  );
}

function ExpiryAlert({ documents }: { documents: VaultDocument[] }) {
  const due = documents.filter(document => document.validity.status === 'expired' || document.validity.status === 'expiring');
  if (!due.length) return null;
  return (
    <Alert className="border-amber-300 bg-amber-50 text-amber-950">
      <CalendarClock aria-hidden="true" />
      <AlertTitle>{due.length === 1 ? 'Une pièce à renouveler' : `${due.length} pièces à renouveler`}</AlertTitle>
      <AlertDescription className="text-amber-900">
        <ul>{due.map(document => <li key={document.id}>{document.label} : {document.validity.status === 'expired' ? `expirée depuis le ${formatDay(document.expiresOn)}` : `expire le ${formatDay(document.expiresOn)}`}</li>)}</ul>
      </AlertDescription>
    </Alert>
  );
}
