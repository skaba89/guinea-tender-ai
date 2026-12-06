/// <reference types="bun-types" />
import { test,expect } from 'bun:test';
import { NextRequest } from 'next/server';
import { POST } from '../app/api/proposals/export/route';
test('proposal export rejects missing origin before accessing data',async()=>{const r=await POST(new NextRequest('https://example.invalid/api/proposals/export',{method:'POST',body:'{}',headers:{'content-type':'application/json'}}));expect(r.status).toBe(403);expect(r.headers.get('cache-control')).toBe('no-store')});
