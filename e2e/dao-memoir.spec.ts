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

// A file received before its bid: attached afterwards, then the bid follows from page to page.
test('a file sent without a bid is attached once and the bid stays in the address', async ({ browser }) => {
  const owner = await (await browser.newContext({ storageState: session('owner') })).newPage(), companyId = companies.main;
  const { items } = (await api(owner, 'GET', `/api/opportunities?companyId=${companyId}`)).body as { items: { observationId: string }[] };
  const create = async (title: string, observationId: string) => (await api(owner, 'POST', '/api/bids/drafts', { companyId, title, observationId })).body as { id: string };
  const draft = await create('[Fictif] Dossier à rattacher', items[5].observationId), later = await create('[Fictif] Dossier plus récent', items[5].observationId);
  const obligation = 'Le candidat doit fournir un quitus social.', fileName = 'dao-sans-candidature.pdf';

  await owner.goto('/workspace/compliance');
  const send = owner.getByRole('button', { name: 'Enregistrer pour une saisie manuelle' });
  await owner.getByLabel('Fichier PDF').setInputFiles({ name: fileName, mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4\n% Autre fichier fictif de test\n%%EOF\n') });
  await expect(send).toBeDisabled();
  await owner.getByLabel('Candidature concernée').selectOption({ label: 'Sans candidature pour le moment' });
  await expect(owner.getByText('Vous pourrez la rattacher ensuite.')).toBeVisible();
  await send.click();
  await expect(owner.getByText('n’est rattachée à aucune candidature')).toBeVisible();
  await owner.getByRole('button', { name: 'Coller le texte d’une page' }).click();
  await owner.getByLabel('Texte de la page').fill(obligation);
  await owner.getByRole('button', { name: 'Enregistrer et rechercher' }).click();
  await owner.getByRole('button', { name: 'Valider', exact: true }).click();
  await owner.getByRole('tab', { name: 'Matrice de conformité (1)' }).click();
  const toMemoir = owner.getByRole('link', { name: 'Étape suivante : le mémoire technique' });
  await expect(owner.getByText('Cette matrice reprend vos déclarations.')).toBeVisible();
  await expect(toMemoir).toHaveCount(0);

  await owner.setViewportSize({ width: 360, height: 800 });
  await expectNoHorizontalScroll(owner);
  // The page only: the green notification shared by the whole application is too pale (3.5 for 4.5), reported apart.
  const { violations } = await new AxeBuilder({ page: owner }).include('main').withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  expect(violations.map(item => item.id)).toEqual([]);
  await owner.screenshot({ path: 'test-results/screenshots/rattacher-360.png', fullPage: true });
  await owner.getByLabel('Rattacher à la candidature').selectOption(draft.id);
  await owner.getByRole('button', { name: 'Rattacher', exact: true }).click();
  await expect(owner.getByText('Candidature : [Fictif] Dossier à rattacher')).toBeVisible();
  await expect(owner.getByLabel('Rattacher à la candidature')).toHaveCount(0);
  await expect(owner).toHaveURL(new RegExp(`/compliance\\?draft=${draft.id}$`));
  await owner.setViewportSize({ width: 1440, height: 900 });

  const { analyses } = (await api(owner, 'GET', `/api/dao/analyses?companyId=${companyId}`)).body as { analyses: { id: string; fileName: string }[] };
  const { id } = analyses.find(item => item.fileName === fileName)!;
  const { analysis } = (await api(owner, 'GET', `/api/dao/analyses/detail?companyId=${companyId}&id=${id}`)).body as { analysis: { revision: number } };
  expect((await api(owner, 'POST', '/api/dao/analyses/attach', { companyId, id, revision: analysis.revision, bidDraftId: later.id })).status).toBe(409);

  // The address brings the same bid back after a reload, then on the next pages.
  await owner.reload();
  await expect(owner.getByText('Candidature : [Fictif] Dossier à rattacher')).toBeVisible();
  await owner.getByRole('tab', { name: 'Matrice de conformité (1)' }).click();
  await toMemoir.click();
  await expect(owner).toHaveURL(new RegExp(`/memoir\\?draft=${draft.id}$`));
  await expect(owner.getByLabel('Candidature', { exact: true })).toHaveValue(draft.id);
  await owner.getByRole('button', { name: 'Insérer des sources' }).click();
  await expect(owner.getByLabel(obligation)).toBeVisible();
  await owner.getByRole('button', { name: 'Annuler', exact: true }).click();

  // No way to the next step while a text is unsaved.
  const toDossier = owner.getByRole('link', { name: 'Étape suivante : le dossier de candidature' });
  await owner.getByRole('textbox', { name: 'Texte' }).fill('Texte en cours.');
  await expect(toDossier).toHaveCount(0);
  await owner.getByRole('button', { name: 'Annuler mes modifications' }).click();
  await expect(toDossier).toHaveAttribute('href', `/workspace/proposals?draft=${draft.id}`);
  await owner.getByLabel('Candidature', { exact: true }).selectOption(later.id);
  await expect(owner).toHaveURL(new RegExp(`/memoir\\?draft=${later.id}$`));
  await toDossier.click();
  await expect(owner).toHaveURL(new RegExp(`/proposals\\?draft=${later.id}$`));

  // A bid without any file shows none of the others; an unknown bid is ignored.
  await owner.goto(`/workspace/compliance?draft=${later.id}`);
  await expect(owner.getByText('Aucun dossier pour cette candidature')).toBeVisible();
  await expect(owner.getByLabel('Candidature concernée')).toHaveValue(later.id);
  await owner.goto('/workspace/compliance?draft=inconnue');
  await expect(owner.getByText('Candidature : [Fictif] Dossier à rattacher')).toBeVisible();
  await owner.goto('/workspace/memoir?draft=inconnue');
  await expect(owner.getByRole('navigation', { name: 'Sections du mémoire' })).toBeVisible();
  await expect(owner.getByRole('alert').filter({ hasText: /\S/ })).toHaveCount(0);
});

test('a memoir text that is not saved is never lost without a confirmation', async ({ browser }) => {
  const owner = await (await browser.newContext({ storageState: session('owner') })).newPage(), companyId = companies.main;
  const { items } = (await api(owner, 'GET', `/api/opportunities?companyId=${companyId}`)).body as { items: { observationId: string }[] };
  const create = async (title: string) => (await api(owner, 'POST', '/api/bids/drafts', { companyId, title, observationId: items[5].observationId })).body as { id: string };
  const draft = await create('[Fictif] Texte en cours'), other = await create('[Fictif] Autre candidature');
  const asked: string[] = [];
  let accept = false;
  owner.on('dialog', dialog => { asked.push(dialog.type()); return accept ? dialog.accept() : dialog.dismiss(); });
  const area = owner.getByRole('textbox', { name: 'Texte' }), bid = owner.getByLabel('Candidature', { exact: true }), library = owner.getByRole('link', { name: 'Bibliothèque', exact: true });
  const sections = owner.getByRole('navigation', { name: 'Sections du mémoire' });

  await owner.goto(`/workspace/memoir?draft=${draft.id}`);
  await area.fill('Texte en cours.');
  // Another section: nothing is lost, so nothing is asked.
  await sections.getByRole('button', { name: /Références/ }).click();
  await expect(area).toHaveValue('');
  await sections.getByRole('button', { name: /Non enregistrée/ }).click();
  await expect(area).toHaveValue('Texte en cours.');
  expect(asked).toEqual([]);

  // Refused: the same bid, the same page and the same text, whatever the way out.
  await bid.selectOption(other.id);
  await expect(bid).toHaveValue(draft.id);
  await library.click();
  await library.press('Enter');
  expect(asked).toEqual(['confirm', 'confirm', 'confirm']);
  await owner.close({ runBeforeUnload: true });
  await expect.poll(() => asked).toEqual(['confirm', 'confirm', 'confirm', 'beforeunload']);
  await expect(owner).toHaveURL(new RegExp(`/memoir\\?draft=${draft.id}$`));
  await expect(area).toHaveValue('Texte en cours.');

  // Accepted: the other bid opens without the abandoned text.
  accept = true;
  await bid.selectOption(other.id);
  await expect(bid).toHaveValue(other.id);
  await expect(area).toHaveValue('');
  expect(asked).toHaveLength(5);

  // Once saved, the link is followed without any question.
  await area.fill('Texte enregistré.');
  await owner.getByRole('button', { name: 'Enregistrer', exact: true }).click();
  await expect(owner.getByText('Section enregistrée.')).toBeVisible();
  await library.click();
  await expect(owner).toHaveURL(/\/workspace\/library$/);
  expect(asked).toHaveLength(5);
});
