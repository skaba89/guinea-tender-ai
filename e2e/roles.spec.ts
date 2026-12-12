import { expect, test } from '@playwright/test';
import { api, companies, session } from './support';

test.describe('a viewer', () => {
  test.use({ storageState: session('viewer') });
  test('reads but cannot prepare, approve, or see administrative files', async ({ page }) => {
    await page.goto('/workspace');
    await expect(page.getByText('Opportunités à examiner')).toBeVisible();
    await expect(page.getByRole('button', { name: /Créer une candidature/ })).toHaveCount(0);
    await expect(page.getByRole('link', { name: 'Offre financière' })).toHaveCount(0);
    const drafts = (await api(page, 'GET', `/api/bids/drafts?companyId=${companies.main}`)).body as { id: string; stage: string; version: number }[];
    const inReview = drafts.find(draft => draft.stage === 'in_review')!;
    expect((await api(page, 'POST', '/api/bids/review', { companyId: companies.main, draftId: inReview.id, action: 'approve', expectedVersion: inReview.version, expectedRevision: '0'.repeat(64) })).status).toBe(403);
    expect((await api(page, 'GET', `/api/companies/cockpit?companyId=${companies.main}`)).body.documents).toBeNull();
  });
  test('sees the company profile without being able to edit it', async ({ page }) => {
    await page.goto('/workspace/settings');
    await expect(page.getByLabel('Raison sociale')).toBeDisabled();
    await expect(page.getByRole('button', { name: 'Enregistrer' })).toHaveCount(0);
  });
});

test.describe('an owner', () => {
  test.use({ storageState: session('owner') });
  test('edits the profile; a save based on an old version is refused', async ({ page }) => {
    await page.goto('/workspace/settings');
    const before = (await api(page, 'GET', `/api/companies/profile?companyId=${companies.main}`)).body;
    await page.getByLabel('Compétences').fill('Maintenance\nFormation\nSupervision');
    await page.getByRole('button', { name: 'Enregistrer' }).click();
    await expect(page.getByText('Profil enregistré.')).toBeVisible();
    expect((await api(page, 'PUT', '/api/companies/profile', { companyId: companies.main, baseUpdatedAt: before.updatedAt, profile: before.profile })).status).toBe(409);
  });
});
