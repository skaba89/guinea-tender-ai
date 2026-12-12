import { expect, type Page } from '@playwright/test';
import { readdirSync, existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { totpCode } from '../src/lib/totp';

export type Role = 'owner' | 'approver' | 'member' | 'viewer' | 'other' | 'newcomer' | 'changer';
type Seed = { accounts: Record<Role, { email: string; password: string; totpSecretHex: string; userId: string }>; companies: { main: string; second: string; other: string } };
const file = process.env.E2E_ACCOUNTS_FILE;
if (!file) throw Error('E2E_ACCOUNTS_FILE required: run e2e/seed.ts first');
export const { accounts, companies }: Seed = JSON.parse(readFileSync(file, 'utf8'));

/** Saved browser session of a role: test.use({ storageState: session('member') }). */
export const session = (role: Role) => join(__dirname, '../test-results/.auth', `${role}.json`);
export const currentCode = (role: Role) => totpCode(Buffer.from(accounts[role].totpSecretHex, 'hex'), Math.floor(Date.now() / 30000));

/** Fills the sign-in form. A code works once and an account has 5 attempts per 10 minutes. */
export async function submitSignIn(page: Page, role: Role, override: { password?: string; code?: string } = {}) {
  await page.goto('/login');
  await page.getByLabel('E-mail professionnel').fill(accounts[role].email);
  await page.getByLabel('Mot de passe').fill(override.password ?? accounts[role].password);
  await page.getByLabel('Code de votre application').fill(override.code ?? currentCode(role));
  await page.getByRole('button', { name: 'Se connecter' }).click();
}

/** Same-origin JSON call with the cookies of the page. */
export async function api(page: Page, method: string, path: string, body?: unknown) {
  if (!page.url().startsWith('http')) await page.goto('/workspace');
  return page.evaluate(async ({ method, path, body }) => {
    const response = await fetch(path, { method, headers: body ? { 'Content-Type': 'application/json' } : undefined, body: body ? JSON.stringify(body) : undefined });
    return { status: response.status, body: await response.json().catch(() => null) };
  }, { method, path, body });
}

/** Every static page of the workspace, found on disk so that a new page is covered. */
const workspaceDir = join(__dirname, '../src/app/workspace');
export const workspacePaths = ['/workspace', ...readdirSync(workspaceDir).filter(name => existsSync(join(workspaceDir, name, 'page.tsx'))).map(name => `/workspace/${name}`)];

export async function expectNoHorizontalScroll(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
}
