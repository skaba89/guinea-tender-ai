/// <reference types="bun-types" />
import {test,expect} from 'bun:test';
import {NextRequest} from 'next/server';
import {GET,POST} from '../app/api/bids/drafts/route';
test('draft list requires a session and prevents caching',async()=>{const r=await GET(new NextRequest('https://example.invalid/api/bids/drafts?companyId=A'));expect(r.status).toBe(401);expect(r.headers.get('cache-control')).toBe('no-store')});
test('draft creation requires trusted origin',async()=>{const r=await POST(new NextRequest('https://example.invalid/api/bids/drafts',{method:'POST',body:'{}'}));expect(r.status).toBe(403)});
