import { Prisma, type PrismaClient } from '@prisma/client';
import { z } from 'zod';
import { companyProfileSchema } from './company-profile';
import { rankOpportunities } from './opportunity-ranking';
import { tenderObservationSchema, type TenderObservation } from './tender-observation';
import type { TenantTx } from './tenant-scope';

// Beyond this size the notices seen longest ago are left out, and the page says so.
export const CATALOG_LIMIT = 20_000;
export const noticePageSize = 20;

export type CatalogNotice = { observationId: string; identity: string; observation: TenderObservation; text: string };
export type Catalog = { notices: CatalogNotice[]; truncated: boolean; countries: string[]; noticeTypes: string[] };

const fold = (value: string) => value.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase();

async function readCatalog(db: PrismaClient, limit: number): Promise<Catalog> {
  const rows = await db.$queryRaw<{ id: string; identity: string; payloadJson: string }[]>(Prisma.sql`
    SELECT t."id", t."identity", t."payloadJson" FROM "TenderObservationVersion" t
    WHERE t."provenance" = 'verified_source' AND NOT EXISTS (
      SELECT 1 FROM "TenderObservationVersion" n WHERE n."identity" = t."identity" AND n."provenance" = 'verified_source'
        AND (n."fetchedAt" > t."fetchedAt" OR (n."fetchedAt" = t."fetchedAt" AND n."id" > t."id")))
    ORDER BY t."fetchedAt" DESC, t."id" DESC LIMIT ${limit + 1}`);
  const notices = rows.slice(0, limit).flatMap(row => {
    const observation = tenderObservationSchema.parse(JSON.parse(row.payloadJson)), details = observation.details;
    if (observation.provenance !== 'verified_source') return [];
    const text = fold([observation.title, observation.externalReference, observation.issuer, details?.noticeType, details?.category, details?.method, ...details?.sectors ?? []].join(' '));
    return [{ observationId: row.id, identity: row.identity, observation, text }];
  });
  return {
    notices, truncated: rows.length > limit,
    countries: [...new Set(notices.map(notice => notice.observation.country))].sort(),
    noticeTypes: [...new Set(notices.flatMap(notice => notice.observation.details?.noticeType ?? []))].sort(),
  };
}

// The catalogue is public data and changes only when a collection runs, so each process
// keeps one parsed copy. Every collection moves the count or the latest date.
const copies = new WeakMap<PrismaClient, { stamp: string; catalog: Promise<Catalog> }>();

/** Current version of every verified notice. Demonstration data never appears here. */
export async function latestNotices(db: PrismaClient, limit = CATALOG_LIMIT): Promise<Catalog> {
  const state = await db.tenderObservationVersion.aggregate({ where: { provenance: 'verified_source' }, _count: true, _max: { fetchedAt: true, createdAt: true } });
  const stamp = [limit, state._count, state._max.fetchedAt?.getTime(), state._max.createdAt?.getTime()].join(':');
  const kept = copies.get(db);
  if (kept?.stamp === stamp) return kept.catalog;
  const catalog = readCatalog(db, limit);
  copies.set(db, { stamp, catalog });
  catalog.catch(() => copies.delete(db));
  return catalog;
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
  sort: z.enum(['home', 'deadline', 'published', 'relevance']).default('home'),
  page: z.coerce.number().int().min(1).max(500).default(1),
});
export type NoticeFilter = z.infer<typeof noticeFilterSchema>;

/** Caller must have authorized the company; tx is its scope. */
export async function searchNotices(tx: TenantTx, { notices, truncated, countries, noticeTypes }: Catalog, scope: { companyId: string; userId: string }, filter: NoticeFilter, now = new Date()) {
  const company = await tx.company.findUniqueOrThrow({ where: { id: scope.companyId }, select: { profileJson: true, country: true } });
  const profile = companyProfileSchema.safeParse(JSON.parse(company.profileJson));
  const marks = new Map((await tx.opportunityMark.findMany({ where: { companyId: scope.companyId, userId: scope.userId } })).map(mark => [mark.identity, mark]));
  // Scoring reads every title again: it is limited to what is displayed, or sorted by it.
  const scoreOf = (observations: TenderObservation[]) => new Map(profile.success ? rankOpportunities(profile.data, observations, now).map(item => [item.externalReference + item.sourceId, item]) : []);
  const words = fold(filter.query).split(/\s+/).filter(Boolean);

  const matching = notices.flatMap(({ observationId, identity, observation, text }) => {
    const status = currentStatus(observation, now), mark = marks.get(identity), details = observation.details;
    const deadline = observation.deadlineAt ? Date.parse(observation.deadlineAt) : null;
    const keep = (filter.status === 'all' || status === filter.status)
      && (!filter.country || observation.country === filter.country)
      && (!filter.noticeType || details?.noticeType === filter.noticeType)
      && (!filter.withinDays || (deadline !== null && deadline > now.getTime() && deadline <= now.getTime() + filter.withinDays * 86_400_000))
      && (filter.mark === 'all' || (filter.mark === 'favorite' ? mark?.favorite === true : !mark?.readAt))
      && words.every(word => text.includes(word));
    if (!keep) return [];
    return [{
      observation, observationId, identity, status, title: observation.title, sourceId: observation.sourceId, externalReference: observation.externalReference,
      issuer: observation.issuer, country: observation.country, publishedAt: observation.publishedAt, deadlineAt: observation.deadlineAt,
      deadlinePrecision: details?.deadlinePrecision ?? null, noticeType: details?.noticeType ?? null, category: details?.category ?? null,
      favorite: mark?.favorite ?? false, read: Boolean(mark?.readAt),
    }];
  });

  type Scores = ReturnType<typeof scoreOf>;
  const scored = (scores: Scores, item: { externalReference: string; sourceId: string }) => scores.get(item.externalReference + item.sourceId);
  const order: Scores = filter.sort === 'relevance' ? scoreOf(matching.map(item => item.observation)) : new Map();
  const time = (value: string | null, missing: number) => value ? Date.parse(value) : missing;
  matching.sort((a, b) => {
    const byPublication = time(b.publishedAt, 0) - time(a.publishedAt, 0);
    if (filter.sort === 'relevance') return (scored(order, b)?.score ?? -1) - (scored(order, a)?.score ?? -1) || byPublication || a.identity.localeCompare(b.identity);
    if (filter.sort === 'home' && (a.country === company.country) !== (b.country === company.country)) return a.country === company.country ? -1 : 1;
    // Past deadlines are useless first: only open notices are ordered by urgency.
    if (filter.sort !== 'published') {
      const urgency = (item: typeof a) => item.status === 'open' ? time(item.deadlineAt, Number.MAX_SAFE_INTEGER) : Number.MAX_SAFE_INTEGER;
      return urgency(a) - urgency(b) || byPublication || a.identity.localeCompare(b.identity);
    }
    return byPublication || a.identity.localeCompare(b.identity);
  });
  const start = (filter.page - 1) * noticePageSize, shown = matching.slice(start, start + noticePageSize);
  const scores = scoreOf(shown.map(item => item.observation));
  return {
    items: shown.map(({ observation: _observation, ...item }) => ({ ...item, score: scored(scores, item)?.score ?? null, matchedTerms: scored(scores, item)?.matchedTerms ?? [] })),
    total: matching.length, page: filter.page, pageSize: noticePageSize, truncated, homeCountry: company.country,
    facets: {
      countries: countries.toSorted((a, b) => Number(b === company.country) - Number(a === company.country)),
      noticeTypes,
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
  const similar = (await latestNotices(db)).notices
    .filter(notice => notice.identity !== identity && fold(notice.observation.title).replace(/[^\p{L}\p{N}]+/gu, ' ').trim() === title)
    .slice(0, 10).map(notice => ({ identity: notice.identity, externalReference: notice.observation.externalReference, status: currentStatus(notice.observation, now), publishedAt: notice.observation.publishedAt, noticeType: notice.observation.details?.noticeType ?? null }));
  return { observationId: current.id, identity, status: currentStatus(observation, now), observation, versions: versions, similar };
}
