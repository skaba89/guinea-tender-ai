/// <reference types="bun-types" />
import {test,expect} from 'bun:test';
import {aggregateDaoReview} from './dao-review-aggregation';
test('review aggregation rejects missing and invalid batch responses',()=>{
 const pages=[{page:1,text:'Références techniques obligatoires'}];
 expect(()=>aggregateDaoReview(pages,[])).toThrow();
 expect(()=>aggregateDaoReview(pages,['not-json'])).toThrow();
 const result=aggregateDaoReview(pages,[JSON.stringify({requirements:[{id:'r1',title:'Références',section:'technical',mandatory:'yes',page:1,quote:'Références techniques obligatoires'}]})]);
 expect(result.batchCount).toBe(1);expect(result.inventoryComplete).toBe(false);expect(result.submissionAuthorized).toBe(false);
});
