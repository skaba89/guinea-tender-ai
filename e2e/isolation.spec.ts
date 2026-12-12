import { expect, test } from '@playwright/test';
import { api, companies, session } from './support';

test.describe('a member of one company', () => {
  test.use({ storageState: session('owner') });

  test('cannot read or change another company', async ({ page }) => {
    await page.goto('/workspace');
    const other = companies.other;
    for (const path of ['cockpit', 'profile', 'opportunities', 'usage', 'deadlines']) expect((await api(page, 'GET', `/api/companies/${path}?companyId=${other}`)).status, path).toBe(403);
    expect((await api(page, 'GET', `/api/bids/drafts?companyId=${other}`)).status).toBe(403);
    expect((await api(page, 'PUT', '/api/companies/profile', {
      companyId: other, baseUpdatedAt: new Date().toISOString(),
      profile: { legalName: 'Usurpé', country: 'GN', sectors: ['x'], skills: [], operatingCountries: ['GN'], references: [] },
    })).status).toBe(403);
  });

  test('switches between their companies, and the choice is kept', async ({ page }) => {
    await page.goto('/workspace');
    await expect(page.getByRole('heading', { level: 1, name: 'Société Fictive Alpha SARL' })).toBeVisible();
    await expect(page.getByText('[Fictif] Logiciel de gestion des archives').first()).toBeVisible();
    await page.getByRole('combobox', { name: 'Entreprise active' }).click();
    await page.getByRole('option', { name: 'Société Fictive Gamma SA' }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Société Fictive Gamma SA' })).toBeVisible();
    await expect(page.getByText('Aucune candidature', { exact: true })).toBeVisible();
    await page.reload();
    await expect(page.getByRole('heading', { level: 1, name: 'Société Fictive Gamma SA' })).toBeVisible();
  });
});

test.describe('the member of the other company', () => {
  test.use({ storageState: session('other') });
  test('sees only their own draft', async ({ page }) => {
    await page.goto('/workspace');
    await expect(page.getByText('[Fictif] Dossier confidentiel de Bêta', { exact: true })).toBeVisible();
    await expect(page.getByText(/Réseau informatique du ministère, lot 1/)).toHaveCount(0);
  });
});
