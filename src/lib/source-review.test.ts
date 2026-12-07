/// <reference types="bun-types" />
import {test,expect} from 'bun:test';
import {createHash} from 'node:crypto';
import {reviewPublisherSnapshot} from './source-review';
import {procurementSources} from './public-source-collector';
test('review does not promote raw source evidence',()=>{
 const text='{"items":[]}',input={sourceId:'world-bank' as const,sourceUrl:procurementSources['world-bank'].url,kind:'json',text,sha256:createHash('sha256').update(text).digest('hex'),fetchedAt:'2026-12-07T10:00:00Z'};
 expect(reviewPublisherSnapshot(input).publishingAuthorized).toBe(false);expect(()=>reviewPublisherSnapshot({...input,text:'altered'})).toThrow();
});
