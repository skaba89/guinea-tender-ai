/// <reference types="bun-types" />
import { test,expect } from 'bun:test';
import { validateDaoExtraction } from './dao-extraction';
const pages=[{page:2,text:'Le soumissionnaire fournit une attestation fiscale valide.'}];
const req={id:'R1',title:'Attestation fiscale',section:'administrative',mandatory:'yes',page:2,quote:'une attestation fiscale valide'};
test('accepts traceable extraction without claiming completeness',()=>{const r=validateDaoExtraction(JSON.stringify({requirements:[req]}),pages);expect(r.requirements.length).toBe(1);expect(r.inventoryComplete).toBe(false);expect(r.requiresHumanReview).toBe(true)});
test('rejects invented quotations, page references and duplicate IDs',()=>{for(const requirements of [[{...req,quote:'ISO 9001'}],[{...req,page:3}],[req,req]])expect(()=>validateDaoExtraction(JSON.stringify({requirements}),pages)).toThrow()});
