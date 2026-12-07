/// <reference types="bun-types" />
import {test,expect} from 'bun:test';
import {buildDaoReviewChecklist} from './dao-review-checklist';
test('cited requirements remain pending and unknown mandatory status blocks',()=>{
 const pages=[{page:1,text:'Attestation fiscale requise'}],outputs=[JSON.stringify({requirements:[{id:'r1',title:'Attestation fiscale',section:'administrative',mandatory:'unknown',page:1,quote:'Attestation fiscale requise'}]})];
 const result=buildDaoReviewChecklist(pages,outputs);
 expect(result.requirements[0].blocking).toBe(true);expect(result.requirements[0].reviewStatus).toBe('pending');expect(result.requirements[0].evidenceId).toBeNull();expect(result.submissionAuthorized).toBe(false);expect(buildDaoReviewChecklist(pages,outputs)).toEqual(result);
});
