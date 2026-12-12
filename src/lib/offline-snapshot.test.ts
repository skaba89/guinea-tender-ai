/// <reference types="bun-types" />
import { afterAll, beforeAll, expect, test } from 'bun:test';
import { createCompany, createNotice, createUser, openTestDatabase } from '../test-support/database';
import { offlineSnapshot } from './offline-snapshot';

let database: Awaited<ReturnType<typeof openTestDatabase>>;
beforeAll(async () => { database = await openTestDatabase(); }, 60000);
afterAll(() => database.close());

test('the device copy holds texts, tasks and comments, and nothing administrative or financial', async () => {
  const { admin, db } = database;
  const owner = await createUser(admin, 'Proprietaire'), outsider = await createUser(admin, 'Etranger');
  const unnamed = await admin.user.create({ data: { email: `sansnom-${owner.id}@example.invalid` } });
  const { id: companyId } = await createCompany(admin, { [owner.id]: 'owner', [unnamed.id]: 'member' });
  const notice = await createNotice(admin), createdBy = owner.id;
  const { id: bidDraftId } = await admin.bidDraft.create({ data: { companyId, observationId: notice.id, title: 'Offre visible', createdBy } });

  // What must stay on the server. Each value is recognisable in the answer.
  const document = await admin.vaultDocument.create({ data: { companyId, kind: 'rccm', label: 'SECRET-PIECE', reference: 'SECRET-REFERENCE', createdBy } });
  await admin.vaultDocumentVersion.create({ data: { companyId, documentId: document.id, version: 1, fileName: 'SECRET-FICHIER.pdf', mediaType: 'application/pdf', sizeBytes: 1, sha256: 'SECRET-EMPREINTE', storageKey: `SECRET-${document.id}`, keyId: 'SECRET-CLE', uploadedBy: createdBy } });
  const offer = await admin.financialOffer.create({ data: { companyId, bidDraftId, title: 'SECRET-OFFRE', createdBy } });
  await admin.financialOfferVersion.create({ data: { companyId, offerId: offer.id, version: 1, linesJson: '["SECRET-PRIX"]', internalJson: '{"margin":"SECRET-MARGE","cost":"SECRET-COUT"}', netMinor: 918273645, taxMinor: 918273645, grossMinor: 918273645, createdBy } });
  await admin.auditEvent.create({ data: { companyId, actorId: createdBy, entityType: 'bid', entityId: bidDraftId, action: 'bid.created', detailsJson: '{"x":"SECRET-AUDIT"}' } });
  for (const [position, sectionKey] of ['methodology', 'financial', 'rccm'].entries()) {
    await admin.bidSection.create({ data: { companyId, bidDraftId, sectionKey, title: sectionKey, kind: 'free', position, body: sectionKey === 'methodology' ? 'Méthode visible' : 'SECRET-SECTION', citationsJson: '[]', unverifiedJson: '["SECRET-CITATION"]', version: 1, updatedBy: createdBy } });
  }
  await admin.bidTask.create({ data: { companyId, bidDraftId, title: 'Tâche visible', assigneeId: unnamed.id, createdBy } });
  await admin.bidComment.create({ data: { companyId, bidDraftId, authorId: unnamed.id, body: 'Commentaire visible' } });
  await admin.bidComment.create({ data: { companyId, bidDraftId, authorId: createdBy, body: 'SECRET-RETIRE', deletedAt: new Date() } });

  const copy = JSON.stringify(await offlineSnapshot(db, owner.id, companyId, bidDraftId));
  for (const visible of ['Offre visible', 'Méthode visible', 'Tâche visible', 'Commentaire visible']) expect(copy).toContain(visible);
  expect(copy).not.toMatch(/SECRET|918273645|@example/);
  expect(copy).not.toContain(document.id);
  expect(copy).not.toContain(offer.id);
  await expect(offlineSnapshot(db, outsider.id, companyId, bidDraftId)).rejects.toThrow('Forbidden');
});
