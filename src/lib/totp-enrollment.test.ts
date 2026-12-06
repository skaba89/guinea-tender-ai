/// <reference types="bun-types" />
import { test,expect } from 'bun:test';
import { authenticatorEnrollmentUri } from './totp-enrollment';
import { encodeBase32 } from './totp';
test('authenticator URI matches TOTP settings',()=>{const secret=new Uint8Array(20).fill(1);const uri=new URL(authenticatorEnrollmentUri(secret,'user@example.invalid'));expect(uri.protocol).toBe('otpauth:');expect(uri.hostname).toBe('totp');expect(uri.searchParams.get('secret')).toBe(encodeBase32(secret));expect(uri.searchParams.get('issuer')).toBe('Tender360 Africa');expect(uri.searchParams.get('digits')).toBe('6');expect(uri.searchParams.get('period')).toBe('30')});
test('rejects invalid label and secret',()=>{expect(()=>authenticatorEnrollmentUri(new Uint8Array(19),'user')).toThrow();expect(()=>authenticatorEnrollmentUri(new Uint8Array(20),'bad:label')).toThrow()});
