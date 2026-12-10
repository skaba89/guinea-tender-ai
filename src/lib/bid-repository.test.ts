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
 const obs=await db.tenderObservationVersion.create({data:{identity:'fixture',fingerprint:'fixture',sourceId:'fixture',externalReference:'R1',provenance:'verified_source',payloadJson:JSON.stringify({sourceId:'fixture',externalReference:'R1',title:'Test',issuer:'Fixture',sourceUrl:'https://example.invalid/a',country:'GN',fetchedAt:new Date().toISOString(),publishedAt:null,deadlineAt:new Date(Date.now()+86400000).toISOString(),status:'open',provenance:'verified_source'}),fetchedAt:new Date()}});
 const data={companyId:company.id,title:'Test',observationId:obs.id};
 await expect(createBidDraft(db,b.id,data)).rejects.toThrow();
 expect(await db.bidDraft.count()).toBe(0);
 const draft=await createBidDraft(db,a.id,data);expect(draft.stage).toBe('drafting');
 expect((await listBidDrafts(db,a.id,company.id)).length).toBe(1);
 await expect(listBidDrafts(db,b.id,company.id)).rejects.toThrow();
 for(const status of ['closed','cancelled','unknown']){
 const payload=JSON.parse(obs.payloadJson);
 await db.tenderObservationVersion.update({where:{id:obs.id},data:{payloadJson:JSON.stringify({...payload,status})}});
 await expect(createBidDraft(db,a.id,data)).rejects.toThrow('Notice not currently open');
 }
 await db.tenderObservationVersion.update({where:{id:obs.id},data:{payloadJson:JSON.stringify({...JSON.parse(obs.payloadJson),deadlineAt:new Date(Date.now()-1000).toISOString()})}});
 await expect(createBidDraft(db,a.id,data)).rejects.toThrow('Notice not currently open');
 await db.tenderObservationVersion.update({where:{id:obs.id},data:{payloadJson:obs.payloadJson}});
 await db.tenderObservationVersion.create({data:{identity:obs.identity,fingerprint:'newer',sourceId:'fixture',externalReference:'R1',provenance:'verified_source',payloadJson:obs.payloadJson,fetchedAt:new Date(obs.fetchedAt.getTime()+1000)}});
 await expect(createBidDraft(db,a.id,data)).rejects.toThrow('Notice not currently open');
 expect(await db.bidDraft.count()).toBe(1);
 }finally{await db.$disconnect();await rm(dir,{recursive:true,force:true})}
},30000);
