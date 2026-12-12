import { expect, test } from '@playwright/test';
import { api, companies, session } from './support';

// Main path: a member turns a notice into a bid, plans it and asks for the review; they
// cannot approve it; another person does. Each later step of the product adds its own spec.
const title = '[Fictif] Fourniture de matériel informatique pour des écoles rurales';

test('notice, bid, responsible, tasks, review by a second person', async ({ browser }) => {
  const member = await (await browser.newContext({ storageState: session('member') })).newPage();

  await member.goto('/workspace/opportunities');
  await member.getByLabel('Rechercher').fill('écoles rurales');
  await expect(member.getByRole('status').filter({ hasText: /^1 avis$/ })).toBeVisible();
  await member.getByRole('button', { name: title, exact: true }).click();
  const notice = member.getByRole('dialog');
  await expect(notice.getByRole('link', { name: /Ouvrir l’avis d’origine/ })).toHaveAttribute('href', 'https://example.invalid/avis/2');
  await notice.getByRole('button', { name: 'Créer une candidature' }).click();
  await notice.getByRole('link', { name: title, exact: true }).click();

  await expect(member).toHaveURL(/\/workspace\/bids\/[^/]+$/);
  const bidUrl = member.url();
  await expect(member.getByRole('heading', { level: 1, name: title })).toBeVisible();
  await member.getByLabel('Responsable').selectOption({ label: 'Fanta Fictive' });
  await member.getByLabel('Échéance interne').fill(new Date(Date.now() + 3 * 86400000).toISOString().slice(0, 10));
  const saved = member.waitForResponse(response => response.url().endsWith('/api/bids/plan'));
  await member.getByRole('button', { name: 'Enregistrer' }).click();
  expect((await saved).status()).toBe(200);

  await member.getByRole('button', { name: 'Ajouter une tâche' }).click();
  await member.getByLabel('Nouvelle tâche').fill('[Fictif] Chiffrer les ordinateurs');
  await member.getByLabel('Attribuée à').selectOption({ label: 'Fanta Fictive' });
  await member.getByRole('button', { name: 'Enregistrer' }).first().click();
  const status = member.getByLabel('État de la tâche [Fictif] Chiffrer les ordinateurs');
  await expect(status).toHaveValue('todo');

  // Nothing is written yet: the page says so, and asks before going on.
  await member.getByRole('button', { name: 'Demander la revue' }).click();
  const warning = member.getByRole('alertdialog');
  await expect(warning).toContainText('Sections vides (8) : Compréhension du besoin');
  await expect(warning).toContainText('rouvrir la candidature, puis de la faire approuver à nouveau');
  await warning.getByRole('button', { name: 'Revenir au dossier' }).click();
  await expect(member.getByText('En rédaction', { exact: true })).toBeVisible();
  await member.getByRole('button', { name: 'Demander la revue' }).click();
  await warning.getByRole('button', { name: 'Demander quand même' }).click();
  await expect(member.getByText('En revue', { exact: true })).toBeVisible();
  await expect(member.getByRole('button', { name: 'Approuver' })).toHaveCount(0);
  // The button is only a convenience: the server refuses too.
  const draftId = bidUrl.split('/').at(-1)!;
  const { version } = ((await api(member, 'GET', `/api/bids/drafts?companyId=${companies.main}`)).body as { id: string; version: number }[]).find(draft => draft.id === draftId)!;
  expect((await api(member, 'POST', '/api/bids/review', { companyId: companies.main, draftId, action: 'approve', expectedVersion: version, expectedRevision: '0'.repeat(64) })).status).toBe(403);

  const approver = await (await browser.newContext({ storageState: session('approver') })).newPage();
  await approver.goto('/workspace');
  await approver.getByRole('link', { name: /attend(ent)? votre validation/ }).click();
  await expect(approver).toHaveURL(/\/workspace\/bids$/);
  await approver.getByRole('link', { name: new RegExp('écoles rurales') }).click();
  await expect(approver.getByRole('button', { name: 'Approuver' })).toBeDisabled();

  await status.selectOption('done');
  await expect(status).toHaveValue('done');
  await approver.reload();
  await approver.getByRole('button', { name: 'Approuver' }).click();
  await expect(approver.getByRole('alertdialog')).toContainText('Sections vides (8)');
  await approver.getByRole('button', { name: 'Approuver quand même' }).click();
  await expect(approver.getByText('Approuvée en interne', { exact: true })).toBeVisible();
  await expect(approver.getByLabel('Historique de la candidature').getByText(/a approuvé la candidature \(version \d+ ; sections vides : 8\)/)).toBeVisible();

  await member.reload();
  await expect(member.getByText('Approuvée en interne', { exact: true })).toBeVisible();
});

test('the opportunities follow the company selected in the bar', async ({ browser }) => {
  const page = await (await browser.newContext({ storageState: session('owner') })).newPage();
  await page.goto('/workspace/opportunities');
  const requested = page.waitForRequest(request => request.url().includes('/api/opportunities?') && request.url().includes(companies.second));
  await page.getByRole('combobox', { name: 'Entreprise active' }).click();
  await page.getByRole('option', { name: 'Société Fictive Gamma SA' }).click();
  await requested;
});
