import { expect, test, type Page } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { api, companies, session } from './support';

// The path shown to a client, from a notice to an approved dossier, through the pages only.
// A member prepares, another person validates and approves, and the file is then checked.
const notice = '[Fictif] Déploiement d’un réseau de fibre optique', piece = '[Fictif] RCCM du dossier complet';
const obligation = 'Le candidat doit fournir une copie de son registre du commerce.';
const shot = (page: Page, name: string) => page.screenshot({ path: `test-results/screenshots/parcours-${name}.png`, fullPage: true });

/**
 * Clicks a button of the review. When points are still open, the page may ask first: here only
 * the sections left empty on purpose may be named, and the decision must be reached in both cases.
 */
async function decide(page: Page, action: string, confirmation: string, reached: string) {
  await page.getByRole('button', { name: action, exact: true }).click();
  const question = page.getByRole('alertdialog'), stage = page.getByText(reached, { exact: true });
  await expect(question.or(stage).first()).toBeVisible();
  if (await question.isVisible()) {
    await expect(question).toContainText('Sections vides (7)');
    await expect(question).not.toContainText('non validées');
    await expect(question).not.toContainText('en brouillon');
    await question.getByRole('button', { name: confirmation, exact: true }).click();
  }
  await expect(stage).toBeVisible();
}

test('from a notice to the approved dossier, with a second person', async ({ browser }) => {
  test.setTimeout(240_000);
  const open = async (role: 'member' | 'approver') => (await browser.newContext({ storageState: session(role) })).newPage();
  const member = await open('member'), approver = await open('approver');

  // Notice, then bid.
  await member.goto('/workspace/opportunities');
  await member.getByLabel('Rechercher').fill('fibre optique');
  await member.getByRole('button', { name: notice, exact: true }).click();
  await member.getByRole('dialog').getByRole('button', { name: 'Créer une candidature' }).click();
  await member.getByRole('dialog').getByRole('link', { name: notice, exact: true }).click();
  await expect(member).toHaveURL(/\/workspace\/bids\/[^/]+$/);
  const bidUrl = member.url(), draftId = bidUrl.split('/').at(-1)!;

  // The proof goes to the vault.
  await member.goto('/workspace/vault');
  await member.getByRole('button', { name: 'Déposer une pièce' }).click();
  const deposit = member.getByRole('dialog');
  await deposit.getByLabel('Type de pièce').selectOption({ label: 'RCCM' });
  await deposit.getByLabel('Intitulé').fill(piece);
  await deposit.getByLabel('Fichier').setInputFiles({ name: 'rccm-fictif.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4\n% Fichier fictif du dossier\n%%EOF\n') });
  await deposit.getByRole('button', { name: 'Déposer' }).click();
  await expect(member.getByText('Pièce déposée.')).toBeVisible();

  // Tender pasted page by page, requirement validated, declared compliant and justified.
  await member.goto('/workspace/compliance');
  await member.getByLabel('Candidature concernée').selectOption(draftId);
  await member.getByLabel('Fichier PDF').setInputFiles({ name: 'dao-fibre-fictif.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4\n% DAO fictif\n%%EOF\n') });
  await member.getByRole('button', { name: 'Enregistrer pour une saisie manuelle' }).click();
  await member.getByRole('button', { name: 'Coller le texte d’une page' }).click();
  await member.getByLabel('Numéro de la page').fill('4');
  await member.getByLabel('Texte de la page').fill(obligation);
  await member.getByRole('button', { name: 'Enregistrer et rechercher' }).click();
  await expect(member.getByText(`« ${obligation} »`)).toBeVisible();
  await member.getByRole('button', { name: 'Valider', exact: true }).click();
  await member.getByRole('tab', { name: 'Matrice de conformité (1)' }).click();
  await member.getByRole('combobox', { name: 'Conformité' }).selectOption('met');
  await member.getByRole('combobox', { name: 'Justificatif' }).selectOption({ label: piece });
  await expect(member.getByText('Chaque exigence obligatoire validée est déclarée conforme et justifiée', { exact: false })).toBeVisible();
  await shot(member, '1-conformite');

  // Memoir: the extract keeps its source; the approver validates the section.
  const section = (page: Page) => page.getByRole('navigation', { name: 'Sections du mémoire' }).getByRole('button', { name: /Conformité aux exigences/ }).click();
  await member.goto(`/workspace/memoir?draft=${draftId}`);
  await section(member);
  await member.getByRole('button', { name: 'Insérer des sources' }).click();
  await member.getByLabel(obligation).check();
  await member.getByRole('button', { name: 'Insérer les extraits' }).click();
  await member.getByRole('button', { name: 'Enregistrer', exact: true }).click();
  await expect(member.getByText('Section enregistrée.')).toBeVisible();
  await approver.goto(`/workspace/memoir?draft=${draftId}`);
  await section(approver);
  await approver.getByRole('button', { name: 'Valider la section' }).click();
  await approver.getByRole('alertdialog').getByRole('button', { name: 'Valider', exact: true }).click();
  await expect(approver.getByText(/validée par Mamadou Fictif/)).toBeVisible();

  // Offer, validated by the approver.
  const offer = '[Fictif] Offre fibre optique';
  await member.goto('/workspace/financial');
  await member.getByRole('button', { name: 'Nouvelle offre' }).click();
  await member.getByLabel('Intitulé de l’offre').fill(offer);
  await member.getByLabel('Candidature liée (facultatif)').selectOption(draftId);
  const line = member.getByRole('listitem').filter({ has: member.getByLabel('Désignation') }).first();
  await line.getByLabel('Désignation').fill('[Fictif] Kilomètre de fibre posée');
  await line.getByLabel('Unité', { exact: true }).fill('km');
  await line.getByLabel('Quantité').fill('12');
  await line.getByLabel('Prix unitaire HT (GNF)').fill('85 000 000');
  await line.getByLabel('Coût unitaire interne').fill('61 234 567');
  await member.getByRole('button', { name: 'Enregistrer l’offre' }).click();
  await expect(member.getByText('Version 1 enregistrée.')).toBeVisible();
  await approver.goto('/workspace/financial');
  await approver.getByRole('button', { name: new RegExp('Offre fibre optique') }).click();
  await approver.getByRole('button', { name: 'Valider l’offre' }).click();
  await expect(approver.getByText('Version 1 validée.')).toBeVisible();

  // Review asked by the one, approved by the other.
  await member.goto(bidUrl);
  await decide(member, 'Demander la revue', 'Demander quand même', 'En revue');
  await expect(member.getByRole('button', { name: 'Approuver' })).toHaveCount(0);
  await approver.goto(bidUrl);
  await decide(approver, 'Approuver', 'Approuver quand même', 'Approuvée en interne');

  // Complete dossier.
  await member.goto('/workspace/proposals');
  await member.getByLabel('Candidature', { exact: true }).selectOption(draftId);
  await expect(member.getByLabel('Offre financière', { exact: true })).toContainText(offer);
  await expect(member.getByRole('checkbox', { name: new RegExp('RCCM du dossier complet') })).toBeChecked();
  await member.getByLabel('Nom du signataire').fill('Personne Fictive');
  await member.getByLabel('Qualité du signataire').fill('Gérante');
  await member.getByLabel('Lieu de signature').fill('Conakry');
  await member.getByLabel(/Validité de l’offre/).fill('90');
  await member.getByRole('button', { name: 'Dossier complet (ZIP)' }).click();
  const produced = member.getByRole('listitem').filter({ hasText: `Dossier complet - ${notice}` });
  await expect(produced.getByText('Prêt', { exact: true })).toBeVisible({ timeout: 90_000 });
  await shot(member, '2-dossier-pret');
  const downloading = member.waitForEvent('download');
  await produced.getByRole('button', { name: 'Télécharger' }).click();
  const file = await downloading, folder = mkdtempSync(join(tmpdir(), 't360-dossier-'));
  expect(file.suggestedFilename()).toMatch(/^Dossier complet - .*\.zip$/);
  execFileSync('unzip', ['-q', await file.path(), '-d', folder]);
  const internal = '99_Interne_a_retirer', verify = (cwd: string) => execFileSync('sha256sum', ['-c', '--quiet', 'SHA256SUMS'], { cwd });
  verify(folder); verify(join(folder, internal));
  // What is given to the buyer: the same file without the internal folder. Its list still holds and does not name it.
  const given = mkdtempSync(join(tmpdir(), 't360-remise-'));
  execFileSync('unzip', ['-q', await file.path(), '-x', `${internal}/*`, '-d', given]);
  expect(readdirSync(given)).not.toContain(internal);
  verify(given);
  expect(readFileSync(join(given, 'SHA256SUMS'), 'utf8')).not.toContain(internal);

  const manifest = JSON.parse(readFileSync(join(folder, internal, 'manifest.json'), 'utf8'));
  expect(manifest.status).toBe('approuvé');
  expect(manifest.bid.approvedVersion).toBe(manifest.bid.version);
  expect(manifest.memoir).toMatchObject({ unvalidatedSections: [], unsourcedClaims: [] });
  expect(manifest.financialOffer).toEqual({ version: 1, status: 'validée' });
  const paths = (manifest.files as { path: string; status: string }[]).map(item => item.path);
  for (const name of ['01_Lettre_de_soumission.docx', '01_Lettre_de_soumission.pdf', '02_Memoire_technique.docx', '02_Memoire_technique.pdf', '03_Matrice_de_conformite.xlsx', '03_Matrice_de_conformite.pdf', '04_Offre_financiere/Offre_financiere.pdf', '04_Offre_financiere/BPU.xlsx', '04_Offre_financiere/DQE.xlsx']) expect(paths).toContain(name);
  expect(manifest.files.filter((item: { status: string }) => item.status === 'brouillon')).toEqual([]);
  expect(paths.some(path => path.startsWith('05_Pieces_administratives/'))).toBe(true);
  const inside = (path: string) => execFileSync('unzip', ['-p', join(folder, path)], { maxBuffer: 1 << 26 }).toString();
  expect(inside('02_Memoire_technique.docx')).toContain('registre du commerce');
  for (const name of (readdirSync(folder, { recursive: true }) as string[]).filter(path => /\.(docx|xlsx)$/.test(path))) expect(inside(name).replace(/\s/g, ''), name).not.toContain('61234567');

  // The other company neither sees nor downloads it.
  const other = await (await browser.newContext({ storageState: session('other') })).newPage();
  const { jobs } = (await api(member, 'GET', `/api/documents?companyId=${companies.main}`)).body as { jobs: { id: string; status: string }[] };
  for (const path of [`/api/documents?companyId=${companies.main}`, `/api/documents/download?companyId=${companies.main}&jobId=${jobs[0].id}`]) expect((await api(other, 'GET', path)).status, path).toBe(403);
});
