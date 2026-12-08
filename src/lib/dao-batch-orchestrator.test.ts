/// <reference types="bun-types" />
import {test,expect} from 'bun:test';
import {runDaoBatchReview} from './dao-batch-orchestrator';
test('reserves quota before provider and fails closed on denial',async()=>{
 let calls=0;const analyze=async()=>{calls++;return '{"requirements":[]}'},pages=[{page:1,text:'Attestation requise'}];
 await expect(runDaoBatchReview(pages,analyze,async()=>false)).rejects.toThrow();expect(calls).toBe(0);
 expect((await runDaoBatchReview(pages,analyze,async()=>true)).submissionAuthorized).toBe(false);expect(calls).toBe(1);
});

test('does not call the provider after quota denial on a later batch',async()=>{
 const pages=Array.from({length:31},(_,i)=>({page:i+1,text:'Attestation requise'}));
 let reservations=0,calls=0;
 await expect(runDaoBatchReview(pages,async()=>{calls++;return '{"requirements":[]}'},async()=>++reservations===1)).rejects.toThrow('Quota unavailable');
 expect(reservations).toBe(2);expect(calls).toBe(1);
});
test('rejects fabricated quotations and batch budget overflow',async()=>{
 const pages=Array.from({length:31},(_,i)=>({page:i+1,text:'Attestation requise'}));
 let calls=0,reservations=0;
 const analyze=async()=>{calls++;return JSON.stringify({requirements:[{id:'r',title:'Critère',section:'administrative',mandatory:'yes',page:1,quote:'citation inventée'}]})};
 const reserve=async()=>{reservations++;return true};
 await expect(runDaoBatchReview(pages,analyze,reserve,1)).rejects.toThrow('Batch budget exceeded');
 expect(calls).toBe(0);expect(reservations).toBe(0);
 await expect(runDaoBatchReview(pages,analyze,reserve)).rejects.toThrow();
 expect(calls).toBe(1);expect(reservations).toBe(1);
});
