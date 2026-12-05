/// <reference types="bun-types" />
import { test,expect } from 'bun:test';
import { PrismaClient } from '@prisma/client';
import { mkdtemp,rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { createCompanyForUser } from './company-repository';
import { authorizeCompany } from './company-authorization';
test('database-backed authorization rejects outsiders and insufficient roles',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'tender360-rbac-'));
 const url='file:'+join(dir,'test.db');
 const db=new PrismaClient({datasourceUrl:url});
 try {
  execFileSync('bun',['x','prisma','db','push','--skip-generate'],{env:{...process.env,DATABASE_URL:url},stdio:'pipe'});
  const owner=await db.user.create({data:{email:'owner@example.invalid'}});
  const viewer=await db.user.create({data:{email:'viewer@example.invalid'}});
  const company=await createCompanyForUser(db,owner.id,{legalName:'Demo',country:'GN',sectors:['IT'],skills:[],operatingCountries:['GN'],references:[]});
  expect(await authorizeCompany(db,owner.id,company.id,'members:manage')).toBe(true);
  expect(await authorizeCompany(db,viewer.id,company.id,'company:read')).toBe(false);
  await db.companyMembership.create({data:{userId:viewer.id,companyId:company.id,role:'viewer'}});
  expect(await authorizeCompany(db,viewer.id,company.id,'company:read')).toBe(true);
  expect(await authorizeCompany(db,viewer.id,company.id,'bid:approve')).toBe(false);
  await db.companyMembership.delete({where:{companyId_userId:{companyId:company.id,userId:viewer.id}}});
  expect(await authorizeCompany(db,viewer.id,company.id,'company:read')).toBe(false);
 } finally {await db.$disconnect();await rm(dir,{recursive:true,force:true})}
},30000);
