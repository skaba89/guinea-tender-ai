/// <reference types="bun-types" />
import { test,expect } from 'bun:test';
import { PrismaClient } from '@prisma/client';
import { mkdtemp,rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { runAuditedCollection,unitsToResume } from './collection-audit';
const good=(sourceId:string)=>({sourceId,status:'collected' as const,attempts:1,sha256:'a'.repeat(64),fetchedAt:'2026-12-06T00:00:00Z'});
test('lease prevents duplicate concurrent collection and records outcomes',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'tender360-lease-')),url='file:'+join(dir,'test.db');
 const db=new PrismaClient({datasourceUrl:url}),old=process.env.ENABLE_PUBLISHER_COLLECTION;
 try{
 process.env.ENABLE_PUBLISHER_COLLECTION='true';
 execFileSync('bun',['x','prisma','db','push','--skip-generate'],{env:{...process.env,DATABASE_URL:url},stdio:'pipe'});
 let enter!:()=>void,release!:()=>void;
 const entered=new Promise<void>(r=>{enter=r}),wait=new Promise<void>(r=>{release=r});
 const first=runAuditedCollection(db,['world-bank'],async()=>{enter();await wait;return good('world-bank')});
 await Promise.race([entered,first.then(()=>{throw Error('runner did not enter')})]);
 try{expect((await runAuditedCollection(db,['world-bank'],async()=>{throw Error('must not run')})).status).toBe('busy')}finally{release()}
 expect((await first).status).toBe('collected');expect(await db.collectionRun.count()).toBe(1);
 await expect(runAuditedCollection(db,['world-bank'],async()=>good('another'))).rejects.toThrow('Invalid collection result');
 const failed=await db.collectionRun.findFirstOrThrow({where:{status:'failed'}});expect(failed.finishedAt).not.toBeNull();
 expect((await db.collectionLease.findUniqueOrThrow({where:{id:'publisher'}})).expiresAt.getTime()).toBe(0);
 // Partial failure: the healthy unit is kept, only the failed one is offered for resumption.
 const partial=await runAuditedCollection(db,['u:a','u:b'],async unit=>unit==='u:a'?{sourceId:unit,status:'failed',attempts:2,errorCode:'unavailable'}:good(unit));
 expect(partial.status).toBe('partial');expect(await unitsToResume(db)).toEqual(['u:a']);
 // A process killed in the middle leaves a running row and an expired lease.
 await db.collectionRun.create({data:{status:'running',startedAt:new Date(Date.now()+1000),sourcesJson:'["u:a","u:b"]',resultsJson:JSON.stringify([good('u:a')])}});
 const crash=await db.collectionRun.findFirstOrThrow({where:{status:'running'}});
 await runAuditedCollection(db,['u:c'],async unit=>good(unit));
 expect((await db.collectionRun.findUniqueOrThrow({where:{id:crash.id}})).status).toBe('interrupted');
 expect(await unitsToResume(db)).toEqual(['u:b']);
 // Another process took the lease over: this run stops instead of writing in parallel.
 await expect(runAuditedCollection(db,['u:a','u:b'],async unit=>{await db.collectionLease.update({where:{id:'publisher'},data:{owner:'other'}});return good(unit)})).rejects.toThrow('lease lost');
 expect((await db.collectionLease.findUniqueOrThrow({where:{id:'publisher'}})).owner).toBe('other');
 }finally{if(old===undefined)delete process.env.ENABLE_PUBLISHER_COLLECTION;else process.env.ENABLE_PUBLISHER_COLLECTION=old;await db.$disconnect();await rm(dir,{recursive:true,force:true})}
},30000);
