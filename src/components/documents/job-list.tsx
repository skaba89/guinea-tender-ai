'use client';

import { useState } from 'react';
import { Download, FileText, RotateCcw, X } from 'lucide-react';
import type { Job } from '@/components/documents/types';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Progress } from '@/components/ui/progress';
import { EmptyState, ErrorState, Panel } from '@/components/workspace-ui';
import { api, errorMessage } from '@/lib/api-client';
import { documentKinds, jobErrors, jobStatuses, OUTPUT_RETENTION_DAYS } from '@/lib/document-factory/kinds';
import { downloadFile } from '@/lib/file-transfer';

const formatSize = (bytes: number) => bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} Ko` : `${(bytes / 1024 / 1024).toFixed(1).replace('.', ',')} Mo`;
const tones: Partial<Record<Job['status'], string>> = { ready: 'border-emerald-300 bg-emerald-50 text-emerald-800', failed: 'border-destructive/40 bg-destructive/5 text-destructive' };

export function JobList({ companyId, jobs, onChanged }: { companyId: string; jobs: Job[]; onChanged: () => Promise<void> }) {
  const [busyId, setBusyId] = useState('');
  const [error, setError] = useState('');
  async function run(id: string, work: () => Promise<unknown>) {
    setBusyId(id); setError('');
    try { await work(); } catch (reason) { setError(errorMessage(reason)); } finally { setBusyId(''); await onChanged(); }
  }
  const act = (job: Job, action: 'cancel' | 'retry') => run(job.id, () => api('/api/documents', { method: 'PATCH', body: { companyId, jobId: job.id, action } }));

  return (
    <Panel title="Documents produits" description={`Conservés ${OUTPUT_RETENTION_DAYS} jours, puis effacés.`}>
      <div className="space-y-4">
        {error && <ErrorState message={error} />}
        {jobs.length === 0 && <EmptyState icon={FileText} title="Aucun document produit" />}
        <ul className="divide-y">
          {jobs.map(job => {
            const active = job.status === 'queued' || job.status === 'running', { label, extension } = documentKinds[job.kind];
            return (
              <li key={job.id} className="flex flex-wrap items-center justify-between gap-3 py-4 first:pt-0 last:pb-0">
                <div className="min-w-0 flex-1 basis-64 space-y-1">
                  <p className="flex flex-wrap items-center gap-2 font-medium"><span className="break-words">{job.outputName ?? `${label} (${extension.toUpperCase()})`}</span><Badge variant="outline" className={tones[job.status]}>{jobStatuses[job.status]}</Badge></p>
                  <p className="text-sm text-muted-foreground break-words">{job.bidDraft?.title} · {new Date(job.createdAt).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' })}{job.outputBytes !== null && job.status === 'ready' && ` · ${formatSize(job.outputBytes)}`}</p>
                  {job.status === 'running' && <Progress value={job.progress} aria-label={`Avancement : ${job.progress} %`} className="max-w-sm" />}
                  {job.status === 'failed' && <p className="text-sm text-destructive">{jobErrors[job.errorCode ?? ''] ?? jobErrors.internal}</p>}
                  {job.status === 'ready' && <p className="font-mono text-xs break-all text-muted-foreground">SHA-256 {job.outputSha256}</p>}
                </div>
                <div className="flex gap-2">
                  {job.status === 'ready' && <Button size="sm" disabled={busyId !== ''} onClick={() => run(job.id, () => downloadFile(`/api/documents/download?companyId=${encodeURIComponent(companyId)}&jobId=${job.id}`))}><Download aria-hidden="true" />Télécharger</Button>}
                  {active && <Button size="sm" variant="outline" disabled={busyId !== ''} onClick={() => act(job, 'cancel')}><X aria-hidden="true" />Annuler</Button>}
                  {(job.status === 'failed' || job.status === 'cancelled') && <Button size="sm" variant="outline" disabled={busyId !== ''} onClick={() => act(job, 'retry')}><RotateCcw aria-hidden="true" />Relancer</Button>}
                </div>
              </li>
            );
          })}
        </ul>
      </div>
    </Panel>
  );
}
