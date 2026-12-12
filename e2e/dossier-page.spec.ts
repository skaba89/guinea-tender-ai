import { expect, test } from '@playwright/test';
import { session } from './support';

// What the dossier page says before anything is produced. No document worker is needed here.
test.use({ storageState: session('owner') });

test('the dossier page keeps the bid in its address and what was typed for the letter', async ({ page }) => {
  const choice = page.getByLabel('Candidature', { exact: true }), name = page.getByLabel('Nom du signataire'), blanks = page.getByText('Lettre de soumission, à compléter');
  await page.goto('/workspace/proposals');
  await choice.selectOption({ label: '[Fictif] Réseau informatique du ministère, lot 1' });
  const id = await choice.inputValue();
  await expect(page).toHaveURL(`/workspace/proposals?draft=${id}`);
  await expect(blanks).toHaveText('Lettre de soumission, à compléter : nom du signataire, qualité du signataire, lieu de signature. Elle portera la mention « Brouillon ».');
  await name.fill('Personne Fictive');
  await page.getByLabel('Lieu de signature').fill('Conakry');
  await expect(blanks).toHaveText('Lettre de soumission, à compléter : qualité du signataire. Elle portera la mention « Brouillon ».');

  await choice.selectOption({ label: '[Fictif] Logiciel de gestion des archives' });
  await expect(name).toHaveValue('');
  await page.getByRole('link', { name: 'Ouvrir le mémoire' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Mémoire technique' })).toBeVisible();
  await page.goBack();
  await expect(page.getByText('La candidature est approuvée, donc figée.')).toContainText('rouvrez-la');
  await choice.selectOption(id);
  await expect(name).toHaveValue('Personne Fictive');

  // The address alone brings the same bid back; an unknown one is not replaced in silence.
  await page.reload();
  await expect(choice).toHaveValue(id);
  await page.goto('/workspace/proposals?draft=inconnue');
  await expect(page.getByText('La candidature demandée n’est pas disponible dans cette entreprise.')).toBeVisible();
  await expect(page.getByText('supprimez du ZIP le dossier 99_Interne_a_retirer')).toBeVisible();
});
