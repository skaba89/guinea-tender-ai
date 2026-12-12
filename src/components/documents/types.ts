import type { DocumentKind, JobStatus } from '@/lib/document-factory/kinds';
import type { VaultKind } from '@/lib/vault-kinds';

export type Job = {
  id: string; kind: DocumentKind; status: JobStatus; progress: number; bidDraftId: string | null; bidDraft: { title: string } | null;
  outputName: string | null; outputBytes: number | null; outputSha256: string | null; errorCode: string | null; createdAt: string; finishedAt: string | null;
};
export type DocumentList = { jobs: Job[]; bids: { id: string; title: string; stage: string }[] };
export type Preparation = {
  bid: { id: string; title: string; stage: string; version: number };
  sections: { title: string; validated: boolean; unverified: string[] }[]; missingSections: string[];
  requirements: { total: number; validated: number; unanswered: number; undecided: number; unmet: number };
  offers: { id: string; title: string; currentVersion: number; status: string }[];
  pieces: { id: string; kind: VaultKind; label: string; expiresOn: string | null; validity: string; hasFile: boolean }[];
};
