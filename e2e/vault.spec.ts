import { expect, test } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { api, companies, session } from './support';

test.describe('the administrative vault', () => {
  test.use({ storageState: session('member') });
  test('deposits a PDF, warns about its expiry, and gives back the same file', async ({ page }) => {
    const file = Buffer.from('%PDF-1.4\n% Fichier fictif de test\n1 0 obj<</Type/Catalog>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n');
    await page.goto('/workspace/vault');
    await expect(page.getByText(/\[Fictif\] Quitus fiscal : expirée depuis/)).toBeVisible();

    await page.getByRole('button', { name: 'Déposer une pièce' }).click();
    const form = page.getByRole('dialog');
    await form.getByLabel('Type de pièce').selectOption({ label: 'RCCM' });
    await form.getByLabel('Intitulé').fill('[Fictif] RCCM de test');
    await form.getByLabel('Date d’expiration').fill(new Date(Date.now() + 15 * 86400000).toISOString().slice(0, 10));
    await form.getByLabel('Fichier').setInputFiles({ name: 'rccm-fictif.pdf', mimeType: 'application/pdf', buffer: file });
    await form.getByRole('button', { name: 'Déposer' }).click();
    await expect(page.getByText('Pièce déposée.')).toBeVisible();
    await expect(page.getByText(/\[Fictif\] RCCM de test : expire le/)).toBeVisible();

    const downloading = page.waitForEvent('download');
    await page.getByRole('listitem').filter({ has: page.getByRole('heading', { name: '[Fictif] RCCM de test' }) }).getByRole('button', { name: 'Télécharger', exact: true }).click();
    expect(readFileSync(await (await downloading).path()).equals(file)).toBe(true);
  });
});

test.describe('a viewer', () => {
  test.use({ storageState: session('viewer') });
  test('has no access to the administrative files', async ({ page }) => {
    await page.goto('/workspace/vault');
    await expect(page.getByText('Accès réservé')).toBeVisible();
    expect((await api(page, 'GET', `/api/vault/documents?companyId=${companies.main}&archived=false`)).status).toBe(403);
  });
});
