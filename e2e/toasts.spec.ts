import { AxeBuilder } from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { session } from './support';

test.use({ storageState: session('owner') });

// The page checks never see a notification: they come after an action.
test('every kind of notification is readable, in light and dark', async ({ page }) => {
  await page.goto('/workspace/settings');
  await page.getByRole('button', { name: /^Enregistrer/ }).click();
  const toast = page.locator('[data-sonner-toast]').filter({ hasText: 'Profil enregistré.' });
  await expect(toast).toBeVisible();
  await toast.hover(); // stays open while the pointer is on it
  const contrast = async () => {
    // Colours are only meaningful once the entrance or the change of colour is over.
    await expect(toast).toHaveCSS('opacity', '1');
    await page.evaluate(() => Promise.all(document.getAnimations().map(animation => animation.finished.catch(() => undefined))));
    const { passes, violations } = await new AxeBuilder({ page }).include('[data-sonner-toaster]').withRules(['color-contrast']).analyze();
    return { checked: passes.length + violations.length, refused: violations.flatMap(item => item.nodes.map(node => node.any[0].message)) };
  };
  expect(await contrast(), 'the notification as shown').toEqual({ checked: 1, refused: [] });
  await page.screenshot({ path: 'test-results/screenshots/notification-succes.png' });

  // Same element, same style sheet, for the kinds and the theme that no short path shows.
  for (const theme of ['light', 'dark']) for (const type of ['success', 'info', 'warning', 'error']) {
    await page.locator('[data-sonner-toaster]').evaluate((element, value) => element.setAttribute('data-sonner-theme', value), theme);
    await toast.evaluate((element, value) => element.setAttribute('data-type', value), type);
    expect(await contrast(), `${type}, ${theme}`).toEqual({ checked: 1, refused: [] });
  }
});
