/// <reference types="bun-types" />
import {test,expect} from 'bun:test';
import {classifyObservationBatch} from './classification-batch';
test('verified observations classified with citations; demos and invented quotes excluded',async()=>{
 const previous=process.env.ENABLE_TENDER_CLASSIFIER;process.env.ENABLE_TENDER_CLASSIFIER='true';
 try{
 const observation={sourceId:'fixture',externalReference:'R1',title:'Technology services',issuer:'Public body',sourceUrl:'https://example.invalid/a',country:'GN',fetchedAt:'2026-12-06T00:00:00Z',publishedAt:null,deadlineAt:null,status:'open',provenance:'verified_source'};
 let calls=0;
 const result=await classifyObservationBatch([{id:'A',observation},{id:'B',observation:{...observation,provenance:'demo'}},{id:'C',observation}],async()=>{calls++;return {sectors:[{sector:'technology',quote:calls===1?'Technology':'invented'}],requiresHumanReview:true,eligibility:'unknown'}});
 expect(result.results.map(r=>r.status)).toEqual(['classified','skipped','failed']);expect(calls).toBe(2);expect(result.eligibilityVerified).toBe(false);
 }finally{if(previous===undefined)delete process.env.ENABLE_TENDER_CLASSIFIER;else process.env.ENABLE_TENDER_CLASSIFIER=previous}
});
