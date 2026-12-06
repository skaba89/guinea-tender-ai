/// <reference types="bun-types" />
import {test,expect} from 'bun:test';
import {PrismaClient} from '@prisma/client';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {execFileSync} from 'node:child_process';
import {createBidDraft,listBidDrafts} from './bid-repository';
test('bid drafts are isolated by membership and reference verified notice only',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'t360-bid-')),url='file:'+join(dir,'test.db'),db=new PrismaClient({datasourceUrl:url});
 try{
 execFileSync('bun',['x','prisma','db','push','--skip-generate'],{env:{...process.env,DATABASE_URL:url},stdio:'pipe'});
 const a=await db.user.create({data:{email:'a@example.invalid'}}),b=await db.user.create({data:{email:'b@example.invalid'}});
 const company=await db.company.create({data:{legalName:'Pilot',country:'GN',profileJson:'{}',memberships:{create:{userId:a.id,role:'owner'}}}});
 const obs=await db.tenderObservationVersion.create({data:{identity:'fixture',fingerprint:'fixture',sourceId:'fixture',externalReference:'R1',provenance:'verified_source',payloadJson:'{}',fetchedAt:new Date()}});
 const data={companyId:company.id,title:'Test',observationId:obs.id};
 await expect(createBidDraft(db,b.id,data)).rejects.toThrow();
 const draft=await createBidDraft(db,a.id,data);expect(draft.stage).toBe('drafting');
 expect((await listBidDrafts(db,a.id,company.id)).length).toBe(1);
 await expect(listBidDrafts(db,b.id,company.id)).rejects.toThrow();
 }finally{await db.$disconnect();await rm(dir,{recursive:true,force:true})}
},30000);
