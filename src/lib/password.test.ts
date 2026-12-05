/// <reference types="bun-types" />
import { test, expect } from 'bun:test';
import { hashPassword, verifyPassword } from './password';
test('salted password hashes verify without storing plaintext',async()=>{const p='Synthetic-password-2026';const a=await hashPassword(p),b=await hashPassword(p);expect(a).not.toBe(b);expect(a).not.toContain(p);expect(await verifyPassword(p,a)).toBe(true);expect(await verifyPassword('Wrong-password-2026',a)).toBe(false)},15000);
test('rejects short passwords and malformed hashes',async()=>{await expect(hashPassword('short')).rejects.toThrow();expect(await verifyPassword('anything','invalid')).toBe(false)});
