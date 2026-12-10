/// <reference types="bun-types" />
import {test,expect} from 'bun:test';
import {randomBytes} from 'node:crypto';
import {sealDocument,openDocument} from './document-envelope';
test('document envelope rejects tenant substitution and tampering',()=>{
 const key=randomBytes(32),bytes=Buffer.from('fixture'),sealed=sealDocument(bytes,key,'A','D');
 expect(openDocument(sealed,key,'A','D')).toEqual(bytes);expect(()=>openDocument(sealed,key,'B','D')).toThrow();expect(()=>openDocument(sealed,key,'A','E')).toThrow();
 const tampered=Buffer.from(sealed);tampered[tampered.length-1]^=1;expect(()=>openDocument(tampered,key,'A','D')).toThrow();
});

test('encrypted documents reject wrong keys and use independent nonces',()=>{const key=randomBytes(32),bytes=Buffer.from('qualification'),a=sealDocument(bytes,key,'A','D'),b=sealDocument(bytes,key,'A','D');expect(a.equals(b)).toBe(false);expect(openDocument(a,key,'A','D')).toEqual(bytes);expect(()=>openDocument(a,randomBytes(32),'A','D')).toThrow();});
