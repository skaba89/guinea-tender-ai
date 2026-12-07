/// <reference types="bun-types" />
import {test,expect} from 'bun:test';
import {runDaoBatchReview} from './dao-batch-orchestrator';
test('reserves quota before provider and fails closed on denial',async()=>{
 let calls=0;const analyze=async()=>{calls++;return '{"requirements":[]}'},pages=[{page:1,text:'Attestation requise'}];
 await expect(runDaoBatchReview(pages,analyze,async()=>false)).rejects.toThrow();expect(calls).toBe(0);
 expect((await runDaoBatchReview(pages,analyze,async()=>true)).submissionAuthorized).toBe(false);expect(calls).toBe(1);
});
