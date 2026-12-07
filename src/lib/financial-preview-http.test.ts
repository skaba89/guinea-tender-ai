/// <reference types="bun-types" />
import {test,expect} from 'bun:test';
import {NextRequest} from 'next/server';
import {POST} from '../app/api/bids/financial-preview/route';
test('financial preview rejects missing origin',async()=>{const r=await POST(new NextRequest('https://example.invalid/api/bids/financial-preview',{method:'POST'}));expect(r.status).toBe(403);expect(r.headers.get('cache-control')).toBe('no-store')});
