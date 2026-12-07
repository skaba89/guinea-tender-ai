/// <reference types="bun-types" />
import {test,expect} from 'bun:test';
import {summarizeDaoCompliance} from './dao-compliance-summary';
test('unknown mandatory requirements count as blockers; empty extraction never authorizes submission',()=>{
 const pages=[{page:1,text:'Attestation fiscale requise'}];
 const result=summarizeDaoCompliance(pages,[JSON.stringify({requirements:[{id:'a',title:'Attestation',section:'administrative',mandatory:'unknown',page:1,quote:'Attestation fiscale requise'}]})]);
 expect(result.blockingCount).toBe(1);expect(result.sections[0].unknownMandatory).toBe(1);expect(result.readyForSubmission).toBe(false);
 expect(summarizeDaoCompliance(pages,['{"requirements":[]}']).readyForSubmission).toBe(false);
});
