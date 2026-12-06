/// <reference types="bun-types" />
import {test,expect} from 'bun:test';
import {NextRequest} from 'next/server';
import {GET} from '../app/api/companies/usage/route';
test('usage summary refuses anonymous requests',async()=>{const r=await GET(new NextRequest('https://example.invalid/api/companies/usage?companyId=A'));expect(r.status).toBe(401);expect(r.headers.get('cache-control')).toBe('no-store')});
