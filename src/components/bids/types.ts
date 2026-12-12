export type Person = { id: string; name: string };
export type Draft = { id: string; title: string; stage: string; version: number; responsibleId: string | null; internalDueOn: string | null; createdBy: string; createdAt: string; updatedAt: string };
export type Task = {
  id: string; parentId: string | null; title: string; description: string; assigneeId: string | null; status: string; dueOn: string | null; version: number; createdBy: string;
};
export type Comment = { id: string; taskId: string | null; authorId: string; body: string; deletedAt: string | null; createdAt: string };
export type AuditEvent = { id: string; actorId: string; action: string; detailsJson: string; createdAt: string };
export type BidDetail = {
  draft: Draft;
  revision: string;
  /** Left open at this revision. draftOffers is null for someone who may not read the offers. */
  points: { unvalidatedSections: string[]; emptySections: string[]; draftOffers: string[] | null; hasDraftOffer: boolean };
  notice: { title: string; issuer: string; sourceUrl: string; status: string; deadlineAt: string | null; changedSinceCreation: boolean } | null;
  people: Person[];
  workers: string[];
  tasks: Task[];
  comments: Comment[];
  audit: AuditEvent[] | null;
  me: { userId: string; role: string; canWrite: boolean; canModerate: boolean; canDecide: boolean; canApprove: boolean };
};
/** What each panel of the detail page receives. */
export type PanelProps = { companyId: string; detail: BidDetail; nameOf: (userId: string) => string; reload: () => Promise<unknown> };
