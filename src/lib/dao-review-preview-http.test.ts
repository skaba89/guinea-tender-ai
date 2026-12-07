/// <reference types="bun-types" />
import {test,expect} from 'bun:test';
import {NextRequest} from 'next/server';
import {POST} from '../app/api/dao/review-preview/route';
test('DAO review preview rejects missing origin',async()=>{const r=await POST(new NextRequest('https://example.invalid/api/dao/review-preview',{method:'POST'}));expect(r.status).toBe(403);expect(r.headers.get('cache-control')).toBe('no-store')});
