import { expect, test } from '@playwright/test';
import { totpCode } from '../src/lib/totp';
import { accounts, api, submitSignIn } from './support';

const { password, totpSecretHex } = accounts.changer, newPassword = 'nouveau-mot-de-passe-fictif';
let lastStep = 0;
/** A code not used yet. The server accepts the next one 30 seconds early, so this waits little. */
async function freshCode() {
  const now = () => Math.floor(Date.now() / 30000);
  const step = Math.max(now(), lastStep + 1);
  await expect.poll(now, { timeout: 60_000 }).toBeGreaterThanOrEqual(step - 1);
  lastStep = step;
  return totpCode(Buffer.from(totpSecretHex, 'hex'), step);
}

// Five attempts in ten minutes for this account: exactly what this test uses.
test('a person changes their password: their other device is signed out, this one is not', async ({ page, browser }) => {
  test.setTimeout(180_000);
  const elsewhere = await (await browser.newContext()).newPage();
  await submitSignIn(elsewhere, 'changer', { code: await freshCode() });
  await expect(elsewhere).toHaveURL(/\/workspace$/);
  await submitSignIn(page, 'changer', { code: await freshCode() });
  await expect(page).toHaveURL(/\/workspace$/);

  const logged: string[] = [];
  page.on('console', message => logged.push(message.text()));
  await page.getByRole('link', { name: /Mon compte/ }).click();
  await expect(page.getByRole('heading', { name: 'Mon compte' })).toBeVisible();
  const submit = async (current: string, confirmation: string, code: string) => {
    await page.getByLabel('Mot de passe actuel').fill(current);
    await page.getByLabel(/^Nouveau mot de passe/).fill(newPassword);
    await page.getByLabel('Confirmer le nouveau mot de passe').fill(confirmation);
    await page.getByLabel('Code à six chiffres').fill(code);
    await page.getByRole('button', { name: 'Changer le mot de passe' }).click();
  };
  const refusal = page.getByRole('main').getByRole('alert');
  await submit(password, 'une-autre-saisie', '000000');
  await expect(refusal).toHaveText('Les deux nouveaux mots de passe sont différents.');
  const code = await freshCode();
  await submit('mauvais-mot-de-passe', newPassword, code);
  await expect(refusal).toHaveText('Mot de passe actuel ou code de sécurité incorrect.');
  expect((await api(elsewhere, 'GET', '/api/companies')).status).toBe(200);

  await submit(password, newPassword, code);
  await expect(page.getByRole('status').filter({ hasText: 'Mot de passe changé. Une autre session a été fermée.' })).toBeVisible();
  await expect(page.getByLabel('Mot de passe actuel')).toHaveValue('');
  expect((await api(elsewhere, 'GET', '/api/companies')).status).toBe(401);
  expect((await api(page, 'GET', '/api/companies')).status).toBe(200);
  expect(logged.filter(text => text.includes(newPassword) || text.includes(password))).toEqual([]);

  await submitSignIn(elsewhere, 'changer', { password: newPassword, code: await freshCode() });
  await expect(elsewhere).toHaveURL(/\/workspace$/);
});
