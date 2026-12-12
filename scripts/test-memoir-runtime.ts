// Memoir sections and DAO requirements under PostgreSQL with the restricted web role. Needs a DISPOSABLE
// migrated database: ADMIN_DATABASE_URL (owner) and DATABASE_URL (tender360_app login).
import { PrismaClient } from '@prisma/client';
import { createCompanyForUser } from '../src/lib/company-repository';
import { BidSectionError, listSectionVersions, saveBidSection } from '../src/lib/bid-sections';
import { DaoAnalysisError, reviewRequirements, storeReadPages } from '../src/lib/dao-analysis';
import { reviewBid } from '../src/lib/bid-review';
import { withCompanyScope, withTenant } from '../src/lib/tenant-scope';

if (process.env.RLS_TEST_DISPOSABLE_DATABASE !== 'true') throw Error('Refusing to run: set RLS_TEST_DISPOSABLE_DATABASE=true on a throwaway database');
const admin = new PrismaClient({ datasourceUrl: process.env.ADMIN_DATABASE_URL });
const app = new PrismaClient();
function check(label: string, ok: boolean) { if (!ok) throw Error(`FAILED: ${label}`); console.log(`ok   ${label}`); }

try {
  const stamp = Date.now();
  const alice = await app.user.create({ data: { email: `alice-${stamp}@example.invalid` } });
  const bob = await app.user.create({ data: { email: `bob-${stamp}@example.invalid` } });
  const profile = { country: 'GN', sectors: ['IT'], skills: [], operatingCountries: ['GN'], references: [] };
  const a = await createCompanyForUser(app, alice.id, { ...profile, legalName: 'A' });
  const b = await createCompanyForUser(app, bob.id, { ...profile, legalName: 'B' });
  const notice = await admin.tenderObservationVersion.create({ data: { identity: `memoir-${stamp}`, fingerprint: 'f', sourceId: 's', externalReference: 'r', provenance: 'demo', payloadJson: '{}', fetchedAt: new Date() } });
  const draft = await withTenant(app, alice.id, a.id, 'bid:write', tx => tx.bidDraft.create({ data: { companyId: a.id, observationId: notice.id, title: 'Dossier', createdBy: alice.id } }));
  const save = (body: string, expectedVersion: number) => withTenant(app, alice.id, a.id, 'bid:write', tx => saveBidSection(tx, { companyId: a.id, bidDraftId: draft.id, sectionKey: 'methodology', body, expectedVersion, authorId: alice.id, origin: 'manual' }));

  const firsts = await Promise.all(Array.from({ length: 8 }, (_, index) => save(`Création ${index}.`, 0)));
  check('8 parallel creations: one wins, seven conflicts', firsts.filter(result => !result.conflict).length === 1);
  const seconds = await Promise.all(Array.from({ length: 8 }, (_, index) => save(`Édition ${index}.`, 1)));
  check('8 parallel edits of version 1: one wins, seven conflicts', seconds.filter(result => !result.conflict).length === 1);
  check('the history holds exactly two versions', (await withCompanyScope(app, a.id, tx => listSectionVersions(tx, a.id, draft.id, 'methodology'))).length === 2);

  // Approval and section edits race: whatever the order, nothing is written after the approval.
  for (let round = 0; round < 10; round++) {
    const seen = await withCompanyScope(app, a.id, tx => tx.bidDraft.findUniqueOrThrow({ where: { id: draft.id } }));
    const section = (await withCompanyScope(app, a.id, tx => listSectionVersions(tx, a.id, draft.id, 'methodology')))[0];
    const approve = withCompanyScope(app, a.id, tx => tx.bidDraft.updateMany({ where: { id: draft.id, stage: 'drafting', version: seen.version }, data: { stage: 'in_review', version: { increment: 1 } } }));
    const [approved, saved] = await Promise.allSettled([approve, save(`Course ${round}.`, section.version)]);
    const passed = approved.status === 'fulfilled' && approved.value.count === 1, written = saved.status === 'fulfilled' && !saved.value.conflict;
    if (passed === written) throw Error(`FAILED: round ${round}: approval ${passed}, edit ${written}`);
    await withCompanyScope(app, a.id, tx => tx.bidDraft.updateMany({ where: { id: draft.id }, data: { stage: 'drafting' } }));
  }
  check('10 races between a change of stage and an edit: exactly one of the two succeeds', true);

  // The same race for the requirements, against the real request for review.
  let analysis = await withTenant(app, alice.id, a.id, 'bid:write', tx => storeReadPages(tx, { companyId: a.id, userId: alice.id, bidDraftId: draft.id, analysisId: null, fileName: 'dao.pdf', bytes: new Uint8Array([1]), pages: [], readMs: 0 }));
  for (let round = 0; round < 10; round++) {
    const seen = await withCompanyScope(app, a.id, tx => tx.bidDraft.findUniqueOrThrow({ where: { id: draft.id } }));
    const [reviewed, added] = await Promise.allSettled([
      reviewBid(app, alice.id, { companyId: a.id, draftId: draft.id, action: 'request_review', expectedVersion: seen.version }),
      withTenant(app, alice.id, a.id, 'bid:write', tx => reviewRequirements(tx, { companyId: a.id, userId: alice.id, id: analysis.id, revision: analysis.revision, changes: [], add: { title: `Exigence ${round}`, section: 'technical', mandatory: 'yes', page: 1, quote: 'Texte.' } })),
    ]);
    if ((reviewed.status === 'fulfilled') === (added.status === 'fulfilled')) throw Error(`FAILED: round ${round}: review ${reviewed.status}, requirement ${added.status}`);
    if (added.status === 'fulfilled') analysis = added.value;
    else if (!(added.reason instanceof DaoAnalysisError && added.reason.code === 'draft_locked')) throw added.reason;
    await withCompanyScope(app, a.id, tx => tx.bidDraft.updateMany({ where: { id: draft.id }, data: { stage: 'drafting' } }));
  }
  check('10 races between a request for review and a requirement: exactly one of the two succeeds', true);

  let refusal = '';
  try { await withTenant(app, bob.id, b.id, 'bid:write', tx => saveBidSection(tx, { companyId: b.id, bidDraftId: draft.id, sectionKey: 'methodology', body: 'Vol.', expectedVersion: 0, authorId: bob.id, origin: 'manual' })); }
  catch (error) { refusal = error instanceof BidSectionError ? error.code : String(error); }
  check('another company cannot write into this draft', refusal === 'draft_not_found');
  let rewritten = true;
  try { await withCompanyScope(app, a.id, tx => tx.bidSectionVersion.updateMany({ data: { body: 'x' } })); } catch { rewritten = false; }
  check('the section history cannot be rewritten', !rewritten);
} finally { await Promise.all([admin.$disconnect(), app.$disconnect()]); }
