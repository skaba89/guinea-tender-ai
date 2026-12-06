/// <reference types="bun-types" />
import {test,expect} from 'bun:test';
import {PrismaClient} from '@prisma/client';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {execFileSync} from 'node:child_process';
import {reserveCompanyUsage} from './usage-reservation';
test('persistent quotas deny exhausted, suspended and unrelated company usage',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'t360-usage-')),url='file:'+join(dir,'test.db'),db=new PrismaClient({datasourceUrl:url});
 try{
 execFileSync('bun',['x','prisma','db','push','--skip-generate'],{env:{...process.env,DATABASE_URL:url},stdio:'pipe'});
 const a=await db.company.create({data:{legalName:'A',country:'GN',profileJson:'{}'}});
 const b=await db.company.create({data:{legalName:'B',country:'GN',profileJson:'{}'}});
 const now=new Date('2026-12-06T00:00:00Z');
 await db.companySubscription.create({data:{companyId:a.id,plan:'starter',status:'active',validUntil:new Date('2027-02-01')}});
 await db.companyUsage.create({data:{companyId:a.id,month:'2026-12',feature:'monthlyExports',count:9}});
 expect((await reserveCompanyUsage(db,a.id,'monthlyExports',now)).allowed).toBe(true);
 expect((await reserveCompanyUsage(db,a.id,'monthlyExports',now)).allowed).toBe(false);
 expect((await reserveCompanyUsage(db,b.id,'monthlyExports',now)).allowed).toBe(false);
 expect((await reserveCompanyUsage(db,a.id,'monthlyExports',new Date('2027-01-01'))).allowed).toBe(true);
 await db.companySubscription.update({where:{companyId:a.id},data:{status:'suspended'}});
 expect((await reserveCompanyUsage(db,a.id,'monthlyAiRuns',now)).allowed).toBe(false);
 }finally{await db.$disconnect();await rm(dir,{recursive:true,force:true})}
},30000);
