/// <reference types="bun-types" />
import {test,expect} from 'bun:test';
import {createHash} from 'node:crypto';
import {reviewPublisherSnapshot} from './source-review';
import {procurementSources} from './public-source-collector';
test('review does not promote raw source evidence',()=>{
 const text='{"items":[]}',input={sourceId:'world-bank' as const,sourceUrl:procurementSources['world-bank'].url,kind:'json',text,sha256:createHash('sha256').update(text).digest('hex'),fetchedAt:'2026-12-07T10:00:00Z'};
 expect(reviewPublisherSnapshot(input).publishingAuthorized).toBe(false);expect(()=>reviewPublisherSnapshot({...input,text:'altered'})).toThrow();
});

test('rejects mismatched publisher metadata, empty evidence and invalid timestamps',()=>{
 const text='{"items":[]}';
 const input={sourceId:'world-bank' as const,sourceUrl:procurementSources['world-bank'].url,kind:procurementSources['world-bank'].kind,text,sha256:createHash('sha256').update(text).digest('hex'),fetchedAt:'2026-12-07T10:00:00Z'};
 const reviewed=reviewPublisherSnapshot(input);
 expect(reviewed.requiresHumanReview).toBe(true);
 expect(reviewed.bytes).toBe(Buffer.byteLength(text));
 expect(()=>reviewPublisherSnapshot({...input,sourceUrl:'https://example.invalid/'})).toThrow();
 expect(()=>reviewPublisherSnapshot({...input,kind:'invalid-kind'})).toThrow();
 expect(()=>reviewPublisherSnapshot({...input,fetchedAt:'invalid'})).toThrow();
 expect(()=>reviewPublisherSnapshot({...input,text:'',sha256:createHash('sha256').update('').digest('hex')})).toThrow();
 const oversized='x'.repeat(2*1024*1024+1);
 expect(()=>reviewPublisherSnapshot({...input,text:oversized,sha256:createHash('sha256').update(oversized).digest('hex')})).toThrow();
});
