import { expect, test } from '@playwright/test';
import { session, submitSignIn, type Role } from './support';

for (const role of ['owner', 'approver', 'member', 'viewer', 'other'] satisfies Role[]) {
  test(`${role} signs in with a password and a one-time code`, async ({ page }) => {
    await submitSignIn(page, role);
    await expect(page).toHaveURL(/\/workspace$/);
    await page.context().storageState({ path: session(role) });
  });
}
