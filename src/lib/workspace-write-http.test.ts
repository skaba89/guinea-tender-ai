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
