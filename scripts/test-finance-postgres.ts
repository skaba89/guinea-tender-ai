// Runs the financial offers against PostgreSQL as the restricted web role.
// Same disposable database as test-rls-runtime.ts.
import { PrismaClient } from '@prisma/client';
import { reviewBid } from '../src/lib/bid-review';
import { createCompanyForUser } from '../src/lib/company-repository';
import { changeTaxRule, createOffer, createTaxRule, exportSchedule, readOffer, saveOfferVersion } from '../src/lib/financial-repository';
import { createTemplate, deleteTemplate, listTemplates, readTemplate } from '../src/lib/financial-templates';
import { withCompanyScope } from '../src/lib/tenant-scope';

if (process.env.RLS_TEST_DISPOSABLE_DATABASE !== 'true' || !process.env.DATABASE_URL || !process.env.ADMIN_DATABASE_URL) throw Error('Refusing to run: set RLS_TEST_DISPOSABLE_DATABASE=true on a throwaway database');
const app = new PrismaClient();
const admin = new PrismaClient({ datasourceUrl: process.env.ADMIN_DATABASE_URL });
let passed = 0;
function check(label: string, ok: boolean) { if (!ok) throw Error(`FAILED: ${label}`); passed += 1; console.log(`ok   ${label}`); }
const fails = (work: Promise<unknown>) => work.then(() => false, () => true);

try {
  const stamp = Date.now(), [alice, bob] = await Promise.all(['a', 'b'].map(name => app.user.create({ data: { email: `finance-${name}-${stamp}@example.invalid` } })));
  const profile = { country: 'GN', sectors: ['IT'], skills: [], operatingCountries: ['GN'], references: [] };
  const a = await createCompanyForUser(app, alice.id, { ...profile, legalName: 'Synthetic A' }), b = await createCompanyForUser(app, bob.id, { ...profile, legalName: 'Synthetic B' });
  const tax = await createTaxRule(app, alice.id, { companyId: a.id, label: 'Synthetic tax', rateBasisPoints: 1000 });
  const content = { title: 'Synthetic', bidDraftId: null, discountBasisPoints: 0, taxRuleIds: [tax.id], unitCosts: { l1: '70' }, lines: [{ id: 'l1', reference: '', designation: 'Line', unit: 'u', quantity: '1.005', unitPriceMinor: '1000', discountBasisPoints: 0 }] };
  check('an unvalidated tax is refused', await fails(createOffer(app, alice.id, { ...content, companyId: a.id, currency: 'GNF' })));
  await changeTaxRule(app, alice.id, { companyId: a.id, taxRuleId: tax.id, action: 'validate' });
  const { id } = await createOffer(app, alice.id, { ...content, companyId: a.id, currency: 'GNF' });
  check('another company’s tax is refused', await fails(createOffer(app, bob.id, { ...content, companyId: b.id, currency: 'GNF' })));
  const race = await Promise.allSettled(Array.from({ length: 4 }, () => saveOfferVersion(app, alice.id, { ...content, companyId: a.id, offerId: id, expectedVersion: 1 })));
  check('four simultaneous saves: exactly one new version', race.filter(result => result.status === 'fulfilled').length === 1);
  const row = await withCompanyScope(app, a.id, tx => tx.financialOfferVersion.findFirstOrThrow({ where: { offerId: id, version: 2 } }));
  check('exact amounts are stored as BigInt', row.netMinor === BigInt(1005) && row.taxMinor === BigInt(101) && row.grossMinor === BigInt(1106));
  check('a foreign offer is unreachable', await fails(readOffer(app, bob.id, a.id, id)) && await fails(readOffer(app, bob.id, b.id, id)) && await fails(exportSchedule(app, bob.id, b.id, id, 'dqe')));
  check('the buyer view holds no cost', !JSON.stringify(await exportSchedule(app, alice.id, a.id, id, 'dqe')).toLowerCase().includes('cost'));
  check('the web role cannot rewrite a saved version', await fails(withCompanyScope(app, a.id, tx => tx.financialOfferVersion.updateMany({ data: { linesJson: '{}' } }))));

  // Reviews and saves race on the same bid: whichever comes first, the approved content is the reviewed one.
  const observation = await admin.tenderObservationVersion.create({ data: { identity: `i-${stamp}`, fingerprint: 'f', sourceId: 's', externalReference: 'r', provenance: 'demo', payloadJson: '{}', fetchedAt: new Date() } });
  for (let round = 0; round < 20; round += 1) {
    const bid = await withCompanyScope(app, a.id, tx => tx.bidDraft.create({ data: { companyId: a.id, observationId: observation.id, title: 'Race', createdBy: alice.id } }));
    const offer = await createOffer(app, alice.id, { ...content, companyId: a.id, currency: 'GNF', bidDraftId: bid.id });
    const [review, save] = await Promise.all([
      reviewBid(app, alice.id, { companyId: a.id, draftId: bid.id, action: 'request_review', expectedVersion: 2 }).then(() => true, () => false),
      saveOfferVersion(app, alice.id, { ...content, companyId: a.id, offerId: offer.id, expectedVersion: 1, bidDraftId: bid.id }).then(() => true, () => false),
    ]);
    if (review === save) throw Error(`FAILED: review and save both ${save ? 'succeeded' : 'failed'}`);
  }
  check('20 races between a review request and a save: exactly one wins each time', true);

  const template = { companyId: a.id, kind: 'bpu' as const, name: 'Synthetic', lines: [{ reference: '', designation: 'X', unit: 'u' }] };
  const twice = await Promise.allSettled([1, 2].map(() => createTemplate(app, alice.id, template)));
  check('two templates with the same name at once: one is kept, the other gets a clear conflict', twice.filter(result => result.status === 'fulfilled').length === 1 && twice.some(result => result.status === 'rejected' && result.reason.status === 409));
  const { id: templateId } = (await listTemplates(app, alice.id, a.id)).templates[0];
  check('another company neither reads nor deletes a template', await fails(readTemplate(app, bob.id, b.id, templateId)) && await fails(readTemplate(app, bob.id, a.id, templateId)) && await fails(deleteTemplate(app, bob.id, { companyId: b.id, templateId })));
  console.log(`${passed} checks passed`);
} finally { await app.$disconnect(); await admin.$disconnect(); }
