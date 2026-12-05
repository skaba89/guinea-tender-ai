/// <reference types="bun-types" />
import { test, expect } from 'bun:test';
import { issueSessionToken, sessionDigest, sessionIsActive } from './session-token';
test('random tokens are distinct and only digest is stored',()=>{const a=issueSessionToken(),b=issueSessionToken();expect(a.token).not.toBe(b.token);expect(a.digest).toBe(sessionDigest(a.token));expect(a.digest).not.toBe(a.token);expect(a.digest.length).toBe(64)});
test('malformed token rejected',()=>expect(()=>sessionDigest('invalid')).toThrow());
test('expired or revoked session fails closed',()=>{const now=new Date('2026-01-01T00:00:00Z');expect(sessionIsActive({expiresAt:now,revokedAt:null},now)).toBe(false);expect(sessionIsActive({expiresAt:new Date(now.getTime()+1000),revokedAt:now},now)).toBe(false);expect(sessionIsActive({expiresAt:new Date(now.getTime()+1000),revokedAt:null},now)).toBe(true)});
