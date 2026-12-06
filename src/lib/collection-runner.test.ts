/// <reference types="bun-types" />
import { test,expect } from 'bun:test';
import { runCollection } from './collection-runner';
import { procurementSources } from './public-source-collector';
test('runner retries a failed publisher and continues independent sources',async()=>{
 const old=process.env.ENABLE_PUBLISHER_COLLECTION;process.env.ENABLE_PUBLISHER_COLLECTION='true';
 try{
 let calls=0;
 const r=await runCollection(['world-bank','dgcmp-guinea'],async id=>{calls++;if(id==='world-bank')throw new Error('unavailable');return {sourceId:id,sourceUrl:procurementSources[id].url,fetchedAt:'2026-12-06T00:00:00Z',sha256:'a'.repeat(64),kind:'html',text:'fixture'}},async()=>{});
 expect(calls).toBe(3);expect(r.map(x=>x.status)).toEqual(['failed','collected']);
 }finally{if(old===undefined)delete process.env.ENABLE_PUBLISHER_COLLECTION;else process.env.ENABLE_PUBLISHER_COLLECTION=old}
});
