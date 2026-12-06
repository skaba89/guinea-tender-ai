/// <reference types="bun-types" />
import { test,expect } from 'bun:test';
import { randomBytes } from 'node:crypto';
import { sealMfaSecret,openMfaSecret } from './mfa-secret';
test('randomized encryption round trip',()=>{const key=randomBytes(32),secret=randomBytes(20);const a=sealMfaSecret(secret,key,'U1');expect(openMfaSecret(a,key,'U1')).toEqual(secret);expect(sealMfaSecret(secret,key,'U1')).not.toBe(a)});
test('rejects wrong key, user and modified ciphertext',()=>{const key=randomBytes(32),a=sealMfaSecret(randomBytes(20),key,'U1');expect(()=>openMfaSecret(a,key,'U2')).toThrow();expect(()=>openMfaSecret(a,randomBytes(32),'U1')).toThrow();const b=a.slice(0,-1)+(a.endsWith('0')?'1':'0');expect(()=>openMfaSecret(b,key,'U1')).toThrow()});
