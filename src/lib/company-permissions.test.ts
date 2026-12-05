/// <reference types="bun-types" />
import { test, expect } from 'bun:test';
import { canAccessCompany } from './company-permissions';
const ctx={userId:'U1',companyId:'C1',permission:'members:manage' as const,membership:{userId:'U1',companyId:'C1',role:'owner'}};
test('owner can manage memberships; member cannot',()=>{expect(canAccessCompany(ctx)).toBe(true);expect(canAccessCompany({...ctx,membership:{...ctx.membership,role:'member'}})).toBe(false)});
test('cross-tenant or foreign membership denied',()=>{expect(canAccessCompany({...ctx,companyId:'C2'})).toBe(false);expect(canAccessCompany({...ctx,userId:'U2'})).toBe(false)});
test('missing and unknown memberships fail closed',()=>{expect(canAccessCompany({...ctx,membership:null})).toBe(false);for(const role of ['admin','constructor','__proto__']) expect(canAccessCompany({...ctx,membership:{...ctx.membership,role}})).toBe(false)});
