/// <reference types="bun-types" />
import {test,expect} from 'bun:test';
import {NextRequest} from 'next/server';
import {GET} from '../app/api/companies/deadlines/route';
test('deadline preview rejects anonymous access',async()=>{const r=await GET(new NextRequest('https://example.invalid/api/companies/deadlines?companyId=A'));expect(r.status).toBe(401);expect(r.headers.get('cache-control')).toBe('no-store')});
