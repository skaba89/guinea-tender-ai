import { expect, test } from '@playwright/test';
import { accounts, companies, currentCode, submitSignIn, workspacePaths } from './support';

for (const path of workspacePaths) {
  test(`${path} sends a visitor without a session to the sign-in page`, async ({ page }) => {
    await page.goto(path);
    await expect(page).toHaveURL(/\/login$/);
    await expect(page.getByText('Société Fictive')).toHaveCount(0);
  });
}

test('company data is refused without a session', async ({ request }) => {
  for (const path of ['/api/companies', `/api/companies/cockpit?companyId=${companies.main}`, `/api/companies/profile?companyId=${companies.main}`, `/api/bids/drafts?companyId=${companies.main}`]) {
    expect((await request.get(path)).status(), path).toBe(401);
  }
});

test('a wrong password is refused, a code works once, and signing out ends the session', async ({ page, context }) => {
  await submitSignIn(page, 'newcomer', { password: 'mauvais-mot-de-passe' });
  await expect(page.getByRole('alert').filter({ hasText: 'incorrects' })).toBeVisible();

  const code = currentCode('newcomer');
  await submitSignIn(page, 'newcomer', { code });
  await expect(page).toHaveURL(/\/workspace$/);
  await expect(page.getByText('rattaché à aucune entreprise')).toBeVisible();

  const replay = await context.request.post('/api/auth/login', {
    data: { email: accounts.newcomer.email, password: accounts.newcomer.password, code }, headers: { origin: new URL(page.url()).origin },
  });
  expect(replay.status()).toBe(401);

  const cookies = await context.cookies();
  await page.getByRole('button', { name: 'Déconnexion' }).click();
  await expect(page).toHaveURL(/\/login$/);
  // The old cookie must be dead on the server, not only removed from the browser.
  await context.addCookies(cookies);
  await page.goto('/workspace');
  await expect(page).toHaveURL(/\/login$/);
});
