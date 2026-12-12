import { Prisma, type PrismaClient } from '@prisma/client';
import { z } from 'zod';
import { companyProfileSchema } from './company-profile';
import { rankOpportunities } from './opportunity-ranking';
import { tenderObservationSchema, type TenderObservation } from './tender-observation';
import type { TenantTx } from './tenant-scope';

const MAX_NOTICES = 5000;
export const noticePageSize = 20;

export type CatalogNotice = { observationId: string; identity: string; observation: TenderObservation };

// Reading and validating thousands of notices takes most of the time of a request, and
// they only change during a collection. The last list is kept while the table has the
// same number of versions and the same last collection date, and never more than a minute.
const CACHE_MS = 60_000;
const cache = new WeakMap<PrismaClient, { stamp: string; readAt: number; notices: Promise<readonly CatalogNotice[]> }>();

/** Current version of every verified notice. Demonstration data never appears here. */
export async function latestNotices(db: PrismaClient): Promise<readonly CatalogNotice[]> {
  const { _count, _max } = await db.tenderObservationVersion.aggregate({ _count: { _all: true }, _max: { fetchedAt: true } });
  const stamp = `${_count._all}:${_max.fetchedAt?.getTime()}`, known = cache.get(db);
  if (known?.stamp === stamp && Date.now() - known.readAt < CACHE_MS) return known.notices;
  const entry = { stamp, readAt: Date.now(), notices: readLatestNotices(db) };
  cache.set(db, entry);
  entry.notices.catch(() => { if (cache.get(db) === entry) cache.delete(db); });
  return entry.notices;
}

async function readLatestNotices(db: PrismaClient): Promise<CatalogNotice[]> {
  const rows = await db.$queryRaw<{ id: string; identity: string; payloadJson: string }[]>(Prisma.sql`
    SELECT t."id", t."identity", t."payloadJson" FROM "TenderObservationVersion" t
    WHERE t."provenance" = 'verified_source' AND NOT EXISTS (
      SELECT 1 FROM "TenderObservationVersion" n WHERE n."identity" = t."identity" AND n."provenance" = 'verified_source'
        AND (n."fetchedAt" > t."fetchedAt" OR (n."fetchedAt" = t."fetchedAt" AND n."id" > t."id")))
    LIMIT ${MAX_NOTICES + 1}`);
  if (rows.length > MAX_NOTICES) throw new Error('Catalogue capacity exceeded');
  return rows.flatMap(row => {
    const observation = tenderObservationSchema.parse(JSON.parse(row.payloadJson));
    return observation.provenance === 'verified_source' ? [{ observationId: row.id, identity: row.identity, observation }] : [];
  });
}

/** A deadline can pass between two collections: the stored "open" is then no longer true. */
export function currentStatus(observation: TenderObservation, now: Date): TenderObservation['status'] {
  return observation.status === 'open' && observation.deadlineAt !== null && Date.parse(observation.deadlineAt) <= now.getTime() ? 'closed' : observation.status;
}

export const noticeFilterSchema = z.object({
  query: z.string().trim().max(200).default(''),
  status: z.enum(['open', 'closed', 'cancelled', 'unknown', 'all']).default('open'),
  country: z.string().regex(/^[A-Z]{2}$/).optional(),
  noticeType: z.string().trim().min(1).max(300).optional(),
  withinDays: z.coerce.number().int().min(1).max(365).optional(),
  mark: z.enum(['all', 'favorite', 'unread']).default('all'),
  sort: z.enum(['deadline', 'published', 'relevance']).default('deadline'),
  page: z.coerce.number().int().min(1).max(500).default(1),
});
export type NoticeFilter = z.infer<typeof noticeFilterSchema>;

const fold = (value: string) => value.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase();

/** Caller must have authorized the company; tx is its scope. */
export async function searchNotices(tx: TenantTx, notices: readonly CatalogNotice[], scope: { companyId: string; userId: string }, filter: NoticeFilter, now = new Date()) {
  const company = await tx.company.findUniqueOrThrow({ where: { id: scope.companyId }, select: { profileJson: true } });
  const profile = companyProfileSchema.safeParse(JSON.parse(company.profileJson));
  const marks = new Map((await tx.opportunityMark.findMany({ where: { companyId: scope.companyId, userId: scope.userId } })).map(mark => [mark.identity, mark]));
  const scores = new Map(profile.success ? rankOpportunities(profile.data, notices.map(notice => notice.observation), now).map(item => [JSON.stringify([item.sourceId, item.externalReference]), item]) : []);
  const words = fold(filter.query).split(/\s+/).filter(Boolean);

  const matching = notices.flatMap(({ observationId, identity, observation }) => {
    const status = currentStatus(observation, now), mark = marks.get(identity), details = observation.details;
    const text = fold([observation.title, observation.externalReference, observation.issuer, details?.noticeType, details?.category, details?.method, ...details?.sectors ?? []].join(' '));
    const deadline = observation.deadlineAt ? Date.parse(observation.deadlineAt) : null;
    const keep = (filter.status === 'all' || status === filter.status)
      && (!filter.country || observation.country === filter.country)
      && (!filter.noticeType || details?.noticeType === filter.noticeType)
      && (!filter.withinDays || (deadline !== null && deadline > now.getTime() && deadline <= now.getTime() + filter.withinDays * 86_400_000))
      && (filter.mark === 'all' || (filter.mark === 'favorite' ? mark?.favorite === true : !mark?.readAt))
      && words.every(word => text.includes(word));
    if (!keep) return [];
    const ranked = scores.get(identity);
    return [{
      observationId, identity, status, title: observation.title, sourceId: observation.sourceId, externalReference: observation.externalReference,
      issuer: observation.issuer, country: observation.country, publishedAt: observation.publishedAt, deadlineAt: observation.deadlineAt,
      deadlinePrecision: details?.deadlinePrecision ?? null, noticeType: details?.noticeType ?? null, category: details?.category ?? null,
      favorite: mark?.favorite ?? false, read: Boolean(mark?.readAt), score: ranked?.score ?? null, matchedTerms: ranked?.matchedTerms ?? [],
    }];
  });

  const time = (value: string | null, missing: number) => value ? Date.parse(value) : missing;
  matching.sort((a, b) => {
    const byPublication = time(b.publishedAt, 0) - time(a.publishedAt, 0);
    if (filter.sort === 'relevance') return (b.score ?? -1) - (a.score ?? -1) || byPublication || a.identity.localeCompare(b.identity);
    // Past deadlines are useless first: only open notices are ordered by urgency.
    if (filter.sort === 'deadline') {
      const urgency = (item: typeof a) => item.status === 'open' ? time(item.deadlineAt, Number.MAX_SAFE_INTEGER) : Number.MAX_SAFE_INTEGER;
      return urgency(a) - urgency(b) || byPublication || a.identity.localeCompare(b.identity);
    }
    return byPublication || a.identity.localeCompare(b.identity);
  });
  const start = (filter.page - 1) * noticePageSize;
  return {
    items: matching.slice(start, start + noticePageSize), total: matching.length, page: filter.page, pageSize: noticePageSize,
    facets: {
      countries: [...new Set(notices.map(notice => notice.observation.country))].sort(),
      noticeTypes: [...new Set(notices.flatMap(notice => notice.observation.details?.noticeType ?? []))].sort(),
    },
  };
}

const compared = {
  title: (o: TenderObservation) => o.title,
  status: (o: TenderObservation) => o.status,
  publishedAt: (o: TenderObservation) => o.publishedAt,
  deadlineAt: (o: TenderObservation) => o.deadlineAt,
  noticeType: (o: TenderObservation) => o.details?.noticeType ?? null,
  category: (o: TenderObservation) => o.details?.category ?? null,
  method: (o: TenderObservation) => o.details?.method ?? null,
  projectId: (o: TenderObservation) => o.details?.projectId ?? null,
  absentFromSource: (o: TenderObservation) => o.details?.absentFromSource ? 'oui' : null,
};

/** One notice with every version collected and what changed between them. */
export async function readNotice(db: PrismaClient, identity: string, now = new Date()) {
  const rows = await db.tenderObservationVersion.findMany({ where: { identity, provenance: 'verified_source' }, orderBy: [{ createdAt: 'asc' }, { id: 'asc' }], take: 200 });
  if (rows.length === 0) return null;
  const current = rows.reduce((best, row) => row.fetchedAt > best.fetchedAt || (row.fetchedAt.getTime() === best.fetchedAt.getTime() && row.id > best.id) ? row : best);
  const parse = (row: typeof current) => tenderObservationSchema.parse(JSON.parse(row.payloadJson));
  const observation = parse(current);
  const versions = rows.map((row, index) => {
    const after = parse(row), before = index > 0 ? parse(rows[index - 1]) : null;
    const changes = before === null ? [] : Object.entries(compared).flatMap(([field, read]) => read(before) === read(after) ? [] : [{ field, before: read(before), after: read(after) }]);
    return { observationId: row.id, fingerprint: row.fingerprint, firstSeenAt: row.createdAt.toISOString(), lastSeenAt: row.fetchedAt.toISOString(), current: row.id === current.id, changes };
  }).reverse();
  // The publisher sometimes issues the same tender under several references. Shown, never merged.
  const title = fold(observation.title).replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  const similar = (await latestNotices(db))
    .filter(notice => notice.identity !== identity && fold(notice.observation.title).replace(/[^\p{L}\p{N}]+/gu, ' ').trim() === title)
    .slice(0, 10).map(notice => ({ identity: notice.identity, externalReference: notice.observation.externalReference, status: currentStatus(notice.observation, now), publishedAt: notice.observation.publishedAt, noticeType: notice.observation.details?.noticeType ?? null }));
  return { observationId: current.id, identity, status: currentStatus(observation, now), observation, versions: versions, similar };
}
