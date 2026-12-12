import { expect, test } from '@playwright/test';
import { session } from './support';

// Main path: a member turns a notice into a bid and asks for approval; they cannot
// approve it; another person does. Each later step of the product adds its own spec.
const title = '[Fictif] Fourniture de matériel informatique pour des écoles rurales';

test('notice, draft, review by a second person', async ({ browser }) => {
  const member = await (await browser.newContext({ storageState: session('member') })).newPage();
  await member.goto('/workspace');
  await member.getByRole('searchbox', { name: 'Rechercher' }).fill('écoles rurales');
  await member.getByRole('button', { name: `Créer une candidature : ${title}` }).first().click();
  await expect(member.getByText('Candidature créée.')).toBeVisible();

  const drafts = member.getByRole('region', { name: 'Candidatures', exact: true });
  const row = drafts.getByRole('listitem').filter({ hasText: title });
  await row.getByRole('button', { name: 'Demander une validation' }).click();
  await expect(row.getByText('En validation')).toBeVisible();
  await expect(row.getByRole('button', { name: 'Approuver' })).toHaveCount(0);

  const approver = await (await browser.newContext({ storageState: session('approver') })).newPage();
  await approver.goto('/workspace');
  await expect(approver.getByText(/attend(ent)? votre validation/)).toBeVisible();
  const toApprove = approver.getByRole('region', { name: 'Candidatures', exact: true }).getByRole('listitem').filter({ hasText: title });
  await toApprove.getByRole('button', { name: 'Approuver' }).click();
  await expect(toApprove.getByText('Approuvée en interne')).toBeVisible();

  await member.reload();
  await expect(row.getByText('Approuvée en interne')).toBeVisible();
});
