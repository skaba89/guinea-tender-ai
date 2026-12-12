import { expect, test } from '@playwright/test';
import { api, companies, session } from './support';

const companyId = companies.main;

test.describe('an owner', () => {
  test.use({ storageState: session('owner') });
  test('sees the plan and its use; nothing is sold without a published price', async ({ page }) => {
    await page.goto('/workspace/billing');
    await expect(page.getByText(/Enterprise · actif jusqu’au/)).toBeVisible();
    await expect(page.getByText('Exports de documents')).toBeVisible();
    await expect(page.getByText(/Les tarifs ne sont pas encore publiés/)).toBeVisible();
    await expect(page.getByText('Aucune facture')).toBeVisible();
    expect((await api(page, 'POST', '/api/billing/invoices', { companyId, plan: 'business', months: 1 })).status).toBe(409);
  });
});

test.describe('a member', () => {
  test.use({ storageState: session('member') });
  test('has no access to the invoices', async ({ page }) => {
    await page.goto('/workspace/billing');
    await expect(page.getByText(/réservés aux propriétaires/)).toBeVisible();
    expect((await api(page, 'GET', `/api/billing?companyId=${companyId}`)).status).toBe(403);
    expect((await api(page, 'POST', '/api/billing/invoices', { companyId, plan: 'business', months: 1 })).status).toBe(403);
  });

  test('chooses their reminders, is told that sending is off, and withdraws consent', async ({ page, browser }) => {
    await page.goto('/workspace/notifications');
    await expect(page.getByText(/n’est pas activé sur ce service/)).toBeVisible();
    const email = page.getByRole('switch', { name: 'Dates limites des avis par E-mail' });
    const whatsapp = page.getByRole('switch', { name: 'Dates limites des avis par WhatsApp' });
    await expect(email).not.toBeChecked();
    await email.click();
    await expect(email).toBeChecked();
    await whatsapp.click();
    await expect(page.getByText('Indiquez un numéro WhatsApp au format international.')).toBeVisible();
    await expect(whatsapp).not.toBeChecked();
    await page.reload();
    await expect(email).toBeChecked();

    // The choice belongs to one person.
    const owner = await (await browser.newContext({ storageState: session('owner') })).newPage();
    await owner.goto('/workspace/notifications');
    await expect(owner.getByRole('switch', { name: 'Dates limites des avis par E-mail' })).not.toBeChecked();

    await email.click();
    await expect(email).not.toBeChecked();
  });
});

test.describe('a viewer', () => {
  test.use({ storageState: session('viewer') });
  test('is not offered reminders about administrative files', async ({ page }) => {
    await page.goto('/workspace/notifications');
    await expect(page.getByText('Dates limites des avis')).toBeVisible();
    await expect(page.getByText('Pièces du coffre à renouveler')).toHaveCount(0);
    expect((await api(page, 'POST', '/api/notifications/preferences', { companyId, channel: 'email', template: 'document_expiring', enabled: true })).status).toBe(403);
  });
});
