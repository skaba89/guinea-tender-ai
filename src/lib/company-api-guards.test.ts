/// <reference types="bun-types" />
import { test,expect } from 'bun:test';
import { NextRequest } from 'next/server';
import { GET,POST } from '../app/api/companies/route';
test('company listing denies missing session without database access',async()=>{
 const result=await GET(new NextRequest('https://example.invalid/api/companies'));
 expect(result.status).toBe(401);
 expect(result.headers.get('cache-control')).toBe('no-store');
});
test('company creation rejects requests without origin',async()=>{
 const result=await POST(new NextRequest('https://example.invalid/api/companies',{method:'POST',body:'{}',headers:{'content-type':'application/json'}}));
 expect(result.status).toBe(403);
 expect(result.headers.get('cache-control')).toBe('no-store');
});
