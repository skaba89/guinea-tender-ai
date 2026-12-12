import { expect, test } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { api, companies, session } from './support';

const companyId = companies.main;

test('a price schedule with a validated tax, its Excel export, and the freeze during a review', async ({ browser }) => {
  const member = await (await browser.newContext({ storageState: session('member') })).newPage();
  const approver = await (await browser.newContext({ storageState: session('approver') })).newPage();
  const { opportunities } = (await api(member, 'GET', `/api/companies/opportunities?companyId=${companyId}`)).body as { opportunities: { title: string; observationId: string }[] };
  const notice = opportunities.find(item => item.title.includes('panneaux solaires'))!;
  const bid = await api(member, 'POST', '/api/bids/drafts', { companyId, title: '[Fictif] Panneaux solaires, offre de prix', observationId: notice.observationId });
  expect(bid.status).toBe(201);

  // A tax can only be used once another role has validated it.
  await member.goto('/workspace/financial');
  await member.getByLabel('Intitulé', { exact: true }).fill('[Fictif] Taxe de test');
  await member.getByLabel('Taux (%)').fill('10');
  await member.getByRole('button', { name: 'Ajouter' }).click();
  await expect(member.getByText('À valider')).toBeVisible();
  await expect(member.getByRole('button', { name: 'Valider ce taux' })).toHaveCount(0);
  await approver.goto('/workspace/financial');
  await approver.getByRole('button', { name: 'Valider ce taux' }).click();
  await expect(approver.getByText(/^Validée le/)).toBeVisible();

  await member.reload();
  await member.getByRole('button', { name: 'Nouvelle offre' }).click();
  await member.getByLabel('Intitulé de l’offre').fill('[Fictif] Offre panneaux solaires');
  await member.getByLabel('Candidature liée (facultatif)').selectOption({ label: '[Fictif] Panneaux solaires, offre de prix' });
  const line = member.getByRole('listitem').filter({ has: member.getByLabel('Désignation') });
  await line.nth(0).getByLabel('Désignation').fill('[Fictif] Panneau de 400 W');
  await line.nth(0).getByLabel('Unité', { exact: true }).fill('u');
  await line.nth(0).getByLabel('Quantité').fill('10');
  await line.nth(0).getByLabel('Prix unitaire HT (GNF)').fill('4 500 000');
  await line.nth(0).getByLabel('Coût unitaire interne').fill('3 111 111');
  await member.getByRole('button', { name: 'Ajouter une ligne' }).click();
  await line.nth(1).getByLabel('Désignation').fill('[Fictif] Pose et mise en service');
  await line.nth(1).getByLabel('Unité', { exact: true }).fill('forfait');
  await line.nth(1).getByLabel('Quantité').fill('2');
  await line.nth(1).getByLabel('Prix unitaire HT (GNF)').fill('1 250 000');
  await line.nth(1).getByLabel('Remise (%)', { exact: true }).fill('10');
  await member.getByLabel(/\[Fictif\] Taxe de test/).check();
  // 10 x 4 500 000 + 2 x 1 250 000 less 10 % = 47 250 000, plus 10 % of tax.
  await expect(member.getByText(/^47\s250\s000\sGNF$/)).toBeVisible();
  await expect(member.getByText(/^51\s975\s000\sGNF$/)).toBeVisible();
  await member.getByRole('button', { name: 'Enregistrer l’offre' }).click();
  await expect(member.getByText('Version 1 enregistrée.')).toBeVisible();
  await expect(member.getByRole('button', { name: 'Valider l’offre' })).toHaveCount(0);

  const downloading = member.waitForEvent('download');
  await member.getByRole('button', { name: 'DQE Excel' }).click();
  const file = await downloading, workbook = execFileSync('unzip', ['-p', await file.path()]).toString();
  expect(file.suggestedFilename()).toMatch(/^DQE v1 BROUILLON.*\.xlsx$/);
  expect(workbook).toContain('Panneau de 400 W');
  expect(workbook).toContain('51975000');
  expect(workbook.replace(/\s/g, '')).not.toContain('3111111'); // the internal cost stays inside

  const { offers } = (await api(member, 'GET', `/api/finance/offers?companyId=${companyId}`)).body as { offers: { id: string; title: string }[] };
  const offerId = offers.find(offer => offer.title === '[Fictif] Offre panneaux solaires')!.id;
  expect((await api(member, 'PATCH', '/api/finance/offers', { companyId, offerId, expectedVersion: 1, action: 'validate' })).status).toBe(403);
  await approver.reload();
  await approver.getByRole('button', { name: /Offre panneaux solaires/ }).click();
  await approver.getByRole('button', { name: 'Valider l’offre' }).click();
  await expect(approver.getByText('Version 1 validée.')).toBeVisible();

  // Once the bid is under review, the offer it contains no longer changes.
  await member.goto(`/workspace/bids/${bid.body.id}`);
  await member.getByRole('button', { name: 'Demander la revue' }).click();
  await expect(member.getByRole('alertdialog')).not.toContainText('Offres financières en brouillon');
  await member.getByRole('button', { name: 'Demander quand même' }).click();
  await expect(member.getByText('En revue', { exact: true })).toBeVisible();
  expect((await api(approver, 'PATCH', '/api/finance/offers', { companyId, offerId, expectedVersion: 1, action: 'reopen' })).status).toBe(409);
  await member.goto('/workspace/financial');
  await member.getByRole('button', { name: /Offre panneaux solaires/ }).click();
  await expect(member.getByText(/cette offre est figée/)).toBeVisible();
  await expect(member.getByLabel('Intitulé de l’offre')).toBeDisabled();
});

test.describe('a viewer', () => {
  test.use({ storageState: session('viewer') });
  test('sees neither the offers nor the internal costs', async ({ page }) => {
    await page.goto('/workspace/financial');
    await expect(page.getByText('Accès réservé')).toBeVisible();
    expect((await api(page, 'GET', `/api/finance/offers?companyId=${companyId}`)).status).toBe(403);
  });
});
