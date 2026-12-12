import { expect, test } from '@playwright/test';
import { AxeBuilder } from '@axe-core/playwright';
import { api, companies, expectNoHorizontalScroll, session } from './support';

// The path without any AI service: approved reference, typed requirement with its page,
// compliance matrix, cited memoir, validation by a second person, freeze during the review.
test('library, tender requirements and memoir without any assistant', async ({ browser }) => {
  test.setTimeout(120_000);
  const open = async (role: 'owner' | 'approver' | 'other') => (await browser.newContext({ storageState: session(role) })).newPage();
  const owner = await open('owner'), approver = await open('approver'), companyId = companies.main;
  const title = '[Fictif] Réseau d’eau de démonstration', text = 'Réhabilitation fictive de 12 kilomètres de réseau d’eau en 2024.';
  const obligation = 'Le candidat doit fournir une attestation fiscale.', warranty = 'Garantie de deux ans sur les pièces.', quote = 'Pouvoir du signataire, si celui-ci n’est pas le représentant légal.';

  await owner.goto('/workspace/library');
  await owner.getByRole('button', { name: 'Ajouter' }).click();
  await owner.getByLabel('Titre').fill(title);
  await owner.getByRole('textbox', { name: 'Texte' }).fill(text);
  await owner.getByRole('button', { name: 'Enregistrer' }).click();
  await expect(owner.getByRole('listitem').filter({ hasText: title })).toBeVisible();
  await expect(owner.getByRole('listitem').filter({ hasText: title }).getByRole('button', { name: 'Approuver' })).toHaveCount(0);
  await approver.goto('/workspace/library');
  const card = approver.getByRole('listitem').filter({ hasText: title });
  await card.getByRole('button', { name: 'Approuver' }).click();
  await approver.getByRole('alertdialog').getByRole('button', { name: 'Approuver' }).click();
  await expect(card.getByText('Approuvé', { exact: true })).toBeVisible();

  const { items } = (await api(owner, 'GET', `/api/opportunities?companyId=${companyId}`)).body as { items: { observationId: string }[] };
  const draft = (await api(owner, 'POST', '/api/bids/drafts', { companyId, title: '[Fictif] Dossier sans assistant', observationId: items[5].observationId })).body as { id: string };

  await owner.goto('/workspace/compliance');
  await owner.getByLabel('Candidature concernée').selectOption(draft.id);
  await owner.getByLabel('Fichier PDF').setInputFiles({ name: 'dao-fictif.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4\n% Fichier fictif de test\n%%EOF\n') });
  await owner.getByRole('button', { name: 'Enregistrer pour une saisie manuelle' }).click();
  await expect(owner.getByText('n’a pas été lu automatiquement')).toBeVisible();
  await owner.getByRole('button', { name: 'Coller le texte d’une page' }).click();
  await owner.getByLabel('Numéro de la page').fill('2');
  await owner.getByLabel('Texte de la page').fill([obligation, quote, warranty, 'La réunion se tient en salle B.'].join('\n'));
  await owner.getByRole('button', { name: 'Enregistrer et rechercher' }).click();
  await expect(owner.getByText(`« ${obligation} »`)).toBeVisible();
  await owner.getByRole('button', { name: 'Valider', exact: true }).click();
  await expect(owner.getByRole('tab', { name: 'Matrice de conformité (1)' })).toBeVisible();

  await owner.getByRole('button', { name: 'Ajouter une exigence' }).click();
  await owner.getByLabel('Intitulé').fill('Pouvoir du signataire');
  await owner.getByLabel('Page', { exact: true }).fill('2');
  await owner.getByLabel('Passage du dossier').fill('Une phrase absente de la page');
  await owner.getByRole('button', { name: 'Enregistrer', exact: true }).click();
  await expect(owner.getByText('Cette citation ne figure pas mot pour mot dans la page indiquée.')).toBeVisible();
  await owner.getByLabel('Passage du dossier').fill(quote);
  await owner.getByRole('button', { name: 'Enregistrer', exact: true }).click();

  // What the search left aside, on a phone and with the keyboard only.
  await owner.setViewportSize({ width: 360, height: 800 });
  await expect(owner.getByText('2 passages non retenus à parcourir').first()).toBeVisible();
  await owner.getByRole('tab', { name: /^Exigences/ }).focus();
  await owner.keyboard.press('ArrowRight');
  await expect(owner.getByRole('tab', { name: 'Passages non retenus (2)' })).toHaveAttribute('aria-selected', 'true');
  const take = owner.getByRole('button', { name: 'Ajouter comme exigence' });
  await expect(take).toHaveCount(2);
  await expectNoHorizontalScroll(owner);
  const { violations } = await new AxeBuilder({ page: owner }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  expect(violations.map(item => item.id)).toEqual([]);
  await owner.screenshot({ path: 'test-results/screenshots/passages-non-retenus-360.png', fullPage: true });
  await owner.keyboard.press('Tab');
  await expect(owner.getByRole('tabpanel')).toBeFocused();
  await owner.keyboard.press('Tab');
  await expect(owner.getByRole('button', { name: /^Page 2/, expanded: true })).toBeFocused();
  await owner.keyboard.press('Tab');
  await expect(take.first()).toBeFocused();
  // Closing the form without saving adds nothing and gives the focus back.
  await owner.keyboard.press('Enter');
  await owner.keyboard.press('Escape');
  await expect(owner.getByRole('dialog')).toHaveCount(0);
  await expect(take.first()).toBeFocused();
  await owner.keyboard.press('Enter');
  const form = owner.getByRole('dialog');
  await expect(form.getByText(`« ${warranty} » page 2`)).toBeVisible();
  await expect(form.getByLabel('Passage du dossier')).toHaveCount(0);
  await expect(form.getByLabel('Caractère')).toHaveValue('unknown');
  await form.getByLabel('Nature').selectOption('technical');
  await form.getByLabel('Caractère').selectOption('yes');
  await owner.screenshot({ path: 'test-results/screenshots/ajouter-un-passage-360.png' });
  await expectNoHorizontalScroll(owner);
  await form.getByLabel('Intitulé').press('Enter');
  await expect(owner.getByRole('tab', { name: 'Passages non retenus (1)' })).toBeVisible();
  await expect(take).toHaveCount(1);
  await expect(take).toBeFocused();
  await owner.setViewportSize({ width: 1440, height: 900 });
  await owner.getByRole('tab', { name: 'Matrice de conformité (3)' }).click();
  await expect(owner.getByText(/1 passage non retenu à parcourir\./)).toBeVisible();
  await owner.getByRole('combobox', { name: 'Conformité' }).first().selectOption('met');
  await expect(owner.getByText('Justificatif manquant')).toBeVisible();
  await owner.getByRole('combobox', { name: 'Justificatif' }).first().selectOption({ label: title });
  await expect(owner.getByText('Justificatif manquant')).toHaveCount(0);

  const references = { name: /Références/ };
  await owner.goto(`/workspace/memoir?draft=${draft.id}`);
  await owner.getByRole('navigation', { name: 'Sections du mémoire' }).getByRole('button', references).click();
  await owner.getByRole('button', { name: 'Insérer des sources' }).click();
  await owner.getByLabel(title).check();
  await owner.getByLabel(quote).check();
  await owner.getByRole('button', { name: 'Insérer les extraits' }).click();
  await expect(owner.getByText('Chaque phrase est reprise mot pour mot')).toBeVisible();
  const area = owner.getByRole('textbox', { name: 'Texte' });
  await area.fill(`${await area.inputValue()}\n\nNotre société est la première du pays.`);
  await expect(owner.getByText('1 affirmation sans source')).toBeVisible();
  await owner.getByRole('button', { name: 'Enregistrer', exact: true }).click();
  await expect(owner.getByText('Section enregistrée.')).toBeVisible();

  await approver.goto(`/workspace/memoir?draft=${draft.id}`);
  await approver.getByRole('navigation', { name: 'Sections du mémoire' }).getByRole('button', references).click();
  await approver.getByRole('button', { name: 'Valider la section' }).click();
  await approver.getByRole('button', { name: 'Accepter et valider' }).click();
  await expect(approver.getByText(/validée par Mamadou Fictif/)).toBeVisible();

  const drafts = (await api(owner, 'GET', `/api/bids/drafts?companyId=${companyId}`)).body as { id: string; version: number }[];
  expect((await api(owner, 'POST', '/api/bids/review', { companyId, draftId: draft.id, action: 'request_review', expectedVersion: drafts.find(item => item.id === draft.id)!.version })).status).toBe(200);
  await area.fill('Texte modifié pendant la revue.');
  await owner.getByRole('button', { name: 'Enregistrer', exact: true }).click();
  await expect(owner.getByText('n’est plus en rédaction').first()).toBeVisible();

  const other = await open('other');
  for (const path of [`/api/memoir?companyId=${companyId}&bidDraftId=${draft.id}`, `/api/knowledge/contents?companyId=${companyId}`, `/api/dao/analyses?companyId=${companyId}`]) expect((await api(other, 'GET', path)).status, path).toBe(403);
});
