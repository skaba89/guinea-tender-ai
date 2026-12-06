/// <reference types="bun-types" />
import {test,expect} from 'bun:test';
import {NextRequest} from 'next/server';
import {POST} from '../app/api/knowledge/search/route';
test('knowledge search rejects requests without trusted origin',async()=>{const r=await POST(new NextRequest('https://example.invalid/api/knowledge/search',{method:'POST',body:'{}'}));expect(r.status).toBe(403);expect(r.headers.get('cache-control')).toBe('no-store')});
