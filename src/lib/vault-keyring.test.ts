/// <reference types="bun-types" />
import { expect, test } from 'bun:test';
import { attachmentHeader, safeFileName } from './file-type';
import { readVaultConfig } from './vault-keyring';

const key = 'a'.repeat(64), other = 'b'.repeat(64);

test('an absent configuration disables the vault, a wrong one is an error', () => {
  expect(readVaultConfig({})).toBeNull();
  const config = readVaultConfig({ VAULT_STORAGE_ROOT: '/private', VAULT_KEYS: `k1:${key}, k2:${other}`, VAULT_CURRENT_KEY: 'k2' })!;
  expect([config.currentKeyId, config.keys.size]).toEqual(['k2', 2]);
  for (const wrong of [
    { VAULT_STORAGE_ROOT: '/private' },
    { VAULT_STORAGE_ROOT: 'relative', VAULT_KEYS: `k1:${key}`, VAULT_CURRENT_KEY: 'k1' },
    { VAULT_STORAGE_ROOT: '/private', VAULT_KEYS: `k1:${key}`, VAULT_CURRENT_KEY: 'k2' },
    { VAULT_STORAGE_ROOT: '/private', VAULT_KEYS: `k1:${key},k1:${other}`, VAULT_CURRENT_KEY: 'k1' },
    { VAULT_STORAGE_ROOT: '/private', VAULT_KEYS: 'k1:short', VAULT_CURRENT_KEY: 'k1' },
  ]) expect(() => readVaultConfig(wrong)).toThrow();
});

test('file names are reduced to a safe last segment and encoded in the header', () => {
  expect(safeFileName('C:\\dossier\\NIF société.pdf', 'pdf')).toBe('NIF société.pdf');
  expect(safeFileName('photo.JPEG', 'jpg')).toBe('photo.JPEG');
  expect(safeFileName('facture.pdf.exe', 'pdf')).toBeNull();
  expect(safeFileName('.pdf', 'pdf')).toBeNull();
  expect(attachmentHeader('Société "X".pdf')).toBe(`attachment; filename="Societe X.pdf"; filename*=UTF-8''Soci%C3%A9t%C3%A9%20%22X%22.pdf`);
});
