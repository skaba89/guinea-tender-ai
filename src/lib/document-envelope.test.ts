/// <reference types="bun-types" />
import {test,expect} from 'bun:test';
import {randomBytes} from 'node:crypto';
import {sealDocument,openDocument} from './document-envelope';
test('document envelope rejects tenant substitution and tampering',()=>{
 const key=randomBytes(32),bytes=Buffer.from('fixture'),sealed=sealDocument(bytes,key,'A','D');
 expect(openDocument(sealed,key,'A','D')).toEqual(bytes);expect(()=>openDocument(sealed,key,'B','D')).toThrow();expect(()=>openDocument(sealed,key,'A','E')).toThrow();
 const tampered=Buffer.from(sealed);tampered[tampered.length-1]^=1;expect(()=>openDocument(tampered,key,'A','D')).toThrow();
});
