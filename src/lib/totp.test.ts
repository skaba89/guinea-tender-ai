/// <reference types="bun-types" />
import { test,expect } from 'bun:test';
import { encodeBase32,generateTotpSecret,totpCode,matchTotpStep } from './totp';
const secret=Buffer.from('12345678901234567890');
test('RFC 6238 SHA1 vector at 59 seconds',()=>expect(totpCode(secret,1,8)).toBe('94287082'));
test('rejects replay and malformed codes',()=>{const code=totpCode(secret,100);expect(matchTotpStep(secret,code,3000,null)).toBe(100);expect(matchTotpStep(secret,code,3000,100)).toBeNull();expect(matchTotpStep(secret,'abc',3000,null)).toBeNull()});
test('generates random secret and encodes base32',()=>{expect(encodeBase32(Buffer.from('foo'))).toBe('MZXW6');expect(generateTotpSecret().length).toBe(20);expect(generateTotpSecret()).not.toEqual(generateTotpSecret())});
