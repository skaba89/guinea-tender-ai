/// <reference types="bun-types" />
import { test, expect } from 'bun:test';
import { PrismaClient } from '@prisma/client';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { createCompanyForUser, listCompaniesForUser } from './company-repository';
test('company membership isolates users and rejects unknown owner', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'tender360-company-'));
  const url = 'file:' + join(dir, 'test.db');
  const db = new PrismaClient({datasourceUrl:url});
  try {
    execFileSync('bun', ['x','prisma','db','push','--skip-generate'], {env:{...process.env,DATABASE_URL:url},stdio:'pipe'});
    const a=await db.user.create({data:{email:'a@example.invalid'}});
    const b=await db.user.create({data:{email:'b@example.invalid'}});
    const profile={legalName:'Demo',country:'GN',sectors:['IT'],skills:['Data'],operatingCountries:['GN'],references:[]};
    const company=await createCompanyForUser(db,a.id,profile);
    expect((await listCompaniesForUser(db,a.id)).map(c=>c.id)).toEqual([company.id]);
    expect(await listCompaniesForUser(db,b.id)).toEqual([]);
    expect((await db.companyMembership.findUnique({where:{companyId_userId:{companyId:company.id,userId:a.id}}}))?.role).toBe('owner');
    await expect(createCompanyForUser(db,'missing-user',profile)).rejects.toThrow();
    expect(await db.company.count()).toBe(1);
  } finally { await db.$disconnect(); await rm(dir,{recursive:true,force:true}); }
}, 30000);
