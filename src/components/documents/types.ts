import type { DocumentKind, JobStatus } from '@/lib/document-factory/kinds';
import type { ServiceDelay } from '@/lib/document-factory/worker-status';
import type { VaultKind } from '@/lib/vault-kinds';

export type Job = {
  id: string; kind: DocumentKind; status: JobStatus; progress: number; bidDraftId: string | null; bidDraft: { title: string } | null;
  outputName: string | null; outputBytes: number | null; outputSha256: string | null; errorCode: string | null; createdAt: string; finishedAt: string | null;
  /** Waiting for too long: see `delay` in the list. */
  delayed: boolean;
};
export type DocumentList = { jobs: Job[]; delay: ServiceDelay; bids: { id: string; title: string; stage: string }[] };
export type Preparation = {
  bid: { id: string; title: string; stage: string; version: number };
  sections: { title: string; validated: boolean; unverified: string[] }[]; missingSections: string[];
  requirements: { total: number; validated: number; unanswered: number; unmet: number; toJustify: number };
  offers: { id: string; title: string; currentVersion: number; status: string }[];
  pieces: { id: string; kind: VaultKind; label: string; expiresOn: string | null; validity: string; hasFile: boolean }[];
};
