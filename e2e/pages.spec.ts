import { AxeBuilder } from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { expectNoHorizontalScroll, session, workspacePaths } from './support';

const widths = [1440, 820, 390, 360];
const shots = join(__dirname, '../test-results/screenshots');
mkdirSync(shots, { recursive: true });

function check(path: string) {
  test(`${path} fits every width, has no accessibility violation and no console error`, async ({ page }) => {
    const problems: string[] = [];
    page.on('console', message => { if (message.type() === 'error') problems.push(message.text()); });
    page.on('pageerror', error => problems.push(error.message));
    for (const width of widths) {
      await page.setViewportSize({ width, height: width < 600 ? 844 : 900 });
      await page.goto(path);
      await page.waitForLoadState('networkidle');
      await page.screenshot({ path: join(shots, `${path.replace(/\W+/g, '-').replace(/^-|-$/g, '') || 'accueil'}-${width}.png`), fullPage: true });
      await expectNoHorizontalScroll(page);
      await expect(page.locator('main')).toHaveCount(1);
      const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
      expect(violations.map(item => `${item.id}: ${item.nodes.map(node => node.target.join(' ')).join(', ')}`), `${width} px`).toEqual([]);
    }
    expect(problems).toEqual([]);
  });
}

test.describe('public pages', () => { for (const path of ['/', '/login', '/offline']) check(path); });
test.describe('workspace', () => {
  test.use({ storageState: session('owner') });
  for (const path of workspacePaths) check(path);

  test('the mobile menu works with the keyboard', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/workspace');
    await page.keyboard.press('Tab');
    await expect(page.getByRole('link', { name: 'Aller au contenu' })).toBeFocused();
    await page.keyboard.press('Tab');
    await page.keyboard.press('Enter');
    const menu = page.getByRole('dialog');
    await expect(menu.getByRole('link', { name: 'Vue d’ensemble' })).toHaveAttribute('aria-current', 'page');
    await page.screenshot({ path: join(shots, 'menu-mobile-390.png'), animations: 'disabled' });
    await page.keyboard.press('Escape');
    await expect(menu).toHaveCount(0);
    await page.getByRole('button', { name: 'Afficher ou masquer le menu' }).click();
    await menu.getByRole('link', { name: 'Profil d’entreprise' }).click();
    await expect(page).toHaveURL(/settings$/);
    await expect(menu).toHaveCount(0);
  });
});
