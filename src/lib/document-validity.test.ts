/// <reference types="bun-types" />
import {test,expect} from 'bun:test';
import {assessDocumentValidity,assessAdministrativeInventory} from './document-validity';
test('expiry boundary and unknown expiry remain explicit',()=>{
 const doc={issuedOn:'2026-01-01',expiresOn:'2026-12-09'};
 expect(assessDocumentValidity(doc,'2026-12-09').status).toBe('expiring');
 expect(assessDocumentValidity(doc,'2026-12-10').status).toBe('expired');
 expect(assessDocumentValidity(doc,'2026-01-01').status).toBe('valid');
 expect(assessDocumentValidity(doc,'2025-12-31').status).toBe('not_yet_valid');
 expect(assessDocumentValidity({...doc,expiresOn:null},'2026-12-09').status).toBe('expiry_unknown');
 expect(assessDocumentValidity(doc,'2026-12-09').submissionAuthorized).toBe(false);
 expect(()=>assessDocumentValidity(doc,'2026-02-30')).toThrow();
 expect(()=>assessDocumentValidity({...doc,expiresOn:'2025-12-31'},'2026-12-09')).toThrow();
});

test('warning thresholds and leap day validation',()=>{const d={issuedOn:'2024-02-29',expiresOn:'2026-12-31'};expect(assessDocumentValidity(d,'2026-12-01',30).status).toBe('expiring');expect(assessDocumentValidity(d,'2026-12-01',29).status).toBe('valid');expect(()=>assessDocumentValidity({...d,issuedOn:'2025-02-29'},'2026-12-01')).toThrow();});

test('inventory distinguishes missing and expired administrative evidence',()=>{const d={id:'a',kind:'RCCM',issuedOn:'2026-01-01',expiresOn:'2026-12-01'};const r=assessAdministrativeInventory(['RCCM','NIF'],[d],'2026-12-10');expect(r.requirements.map(x=>x.status)).toEqual(['review_required','missing']);expect(r.submissionAuthorized).toBe(false);expect(()=>assessAdministrativeInventory(['RCCM'],[d,d],'2026-12-10')).toThrow();});
