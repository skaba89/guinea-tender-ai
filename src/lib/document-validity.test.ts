/// <reference types="bun-types" />
import {test,expect} from 'bun:test';
import {assessDocumentValidity} from './document-validity';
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
