/// <reference types="bun-types" />
import {test,expect} from 'bun:test';
import {NextRequest} from 'next/server';
import {POST as inventory} from '../app/api/companies/administrative-inventory/route';
import {POST as review} from '../app/api/bids/review/route';
import {POST as syncTitle} from '../app/api/bids/sync-title/route';
test('workspace write APIs reject requests without origin before database access',async()=>{
 for(const handler of [inventory,review,syncTitle]){
 const response=await handler(new NextRequest('https://example.invalid/api/test',{method:'POST'}));
 expect(response.status).toBe(403);
 expect(response.headers.get('cache-control')).toBe('no-store');
 }
});

test('workspace write APIs require session even with allowed origin',async()=>{const previous=process.env.APP_ORIGIN;process.env.APP_ORIGIN='https://example.invalid';try{for(const handler of [inventory,review,syncTitle]){const r=await handler(new NextRequest('https://example.invalid/api/test',{method:'POST',headers:{origin:'https://example.invalid','content-type':'application/json'},body:'{}'}));expect(r.status).toBe(401);expect(r.headers.get('cache-control')).toBe('no-store')}}finally{if(previous===undefined)delete process.env.APP_ORIGIN;else process.env.APP_ORIGIN=previous}});
