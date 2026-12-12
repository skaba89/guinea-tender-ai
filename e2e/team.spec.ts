import { expect, test, type Page } from '@playwright/test';
import { totpCode } from '../src/lib/totp';
import { accounts, api, companies, currentCode, session } from './support';

const companyId = companies.main;
/** The key shown to the invitee, as their authenticator application reads it. */
function decodeBase32(text: string) {
  const bits = [...text.replace(/\s/g, '')].map(letter => 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'.indexOf(letter).toString(2).padStart(5, '0')).join('');
  return Buffer.from(bits.match(/.{8}/g)!.map(byte => parseInt(byte, 2)));
}

async function invite(owner: Page, email: string, role: string) {
  await owner.goto('/workspace/team');
  await owner.getByLabel('Adresse e-mail').fill(email);
  await owner.getByLabel('Rôle', { exact: true }).selectOption({ label: role });
  await owner.getByRole('button', { name: 'Créer le lien' }).click();
  const link = await owner.getByLabel('Lien d’invitation').inputValue();
  expect(new URL(link).origin).toBe(new URL(owner.url()).origin);
  return link;
}

test.describe('an owner', () => {
  test.use({ storageState: session('owner') });

  test('invites someone without an account, who enrolls, joins, then is removed', async ({ page, browser }) => {
    const email = 'invitee@e2e.invalid', password = 'mot-de-passe-fictif-1';
    const link = await invite(page, email, 'Membre');

    const guest = await (await browser.newContext()).newPage();
    const requested: string[] = [], logged: string[] = [];
    guest.on('request', request => requested.push(request.url()));
    guest.on('console', message => logged.push(message.text()));
    await guest.goto(link);
    await expect(guest.getByRole('heading', { name: 'Rejoindre Société Fictive Alpha SARL' })).toBeVisible();
    await guest.getByLabel('Nom et prénom').fill('Kadiatou Fictive');
    await guest.getByLabel(/^Choisir un mot de passe/).fill(password);
    await guest.getByLabel('Confirmer le mot de passe').fill(password);
    const key = (await guest.getByTestId('totp-secret').innerText()).replace(/\s/g, '');
    const secret = decodeBase32(key);
    await expect(guest.getByRole('img', { name: /^Code QR/ })).toBeVisible();
    // The code is drawn here: nothing is asked from another site, and the key is in no request.
    expect(requested.filter(url => /^https?:/.test(url) && new URL(url).origin !== new URL(link).origin)).toEqual([]);
    expect([...requested, ...logged].filter(text => text.includes(key))).toEqual([]);
    await guest.getByLabel('Code à six chiffres').fill(totpCode(secret, Math.floor(Date.now() / 30000)));
    await guest.getByRole('button', { name: 'Créer mon compte et rejoindre' }).click();
    await expect(guest).toHaveURL(/\/workspace$/);
    await expect(guest.getByText('Opportunités à examiner')).toBeVisible();
    expect((await api(guest, 'POST', '/api/companies/invitations', { companyId, email: 'x@e2e.invalid', role: 'owner' })).status).toBe(403);

    // The link works once.
    const late = await (await browser.newContext()).newPage();
    await late.goto(link);
    await expect(late.getByText('Invitation non utilisable')).toBeVisible();

    await page.reload();
    await page.getByRole('button', { name: 'Retirer Kadiatou Fictive' }).click();
    await page.getByRole('alertdialog').getByRole('button', { name: 'Retirer', exact: true }).click();
    await expect(page.getByText('Kadiatou Fictive')).toHaveCount(0);
    expect((await api(guest, 'GET', `/api/companies/cockpit?companyId=${companyId}`)).status).toBe(403);
  });

  test('invites an existing account; a revoked link is refused', async ({ page, browser }) => {
    const { email, password } = accounts.newcomer;
    const revoked = await invite(page, email, 'Lecteur');
    await page.getByRole('button', { name: 'Révoquer' }).click();
    await expect(page.getByText('Révoquée')).toBeVisible();
    const guest = await (await browser.newContext()).newPage();
    await guest.goto(revoked);
    await expect(guest.getByText('Invitation non utilisable')).toBeVisible();

    const link = await invite(page, email, 'Lecteur');
    await guest.goto('about:blank');
    await guest.goto(link);
    await guest.getByLabel('Votre mot de passe actuel').fill(password);
    await guest.getByLabel('Code à six chiffres').fill(currentCode('newcomer'));
    await guest.getByRole('button', { name: 'Se connecter et rejoindre' }).click();
    await expect(guest).toHaveURL(/\/workspace$/);
    await expect(guest.getByRole('link', { name: 'Offre financière' })).toHaveCount(0);
    expect((await api(page, 'DELETE', '/api/companies/members', { companyId, userId: accounts.newcomer.userId })).status).toBe(200);
  });
});

test.describe('a member', () => {
  test.use({ storageState: session('member') });
  test('sees the team but cannot change it', async ({ page }) => {
    await page.goto('/workspace/team');
    await expect(page.getByText('Aïssatou Fictive')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Créer le lien' })).toHaveCount(0);
    expect((await api(page, 'PATCH', '/api/companies/members', { companyId, userId: accounts.member.userId, expectedRole: 'member', role: 'owner' })).status).toBe(403);
  });
});
