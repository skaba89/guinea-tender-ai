/// <reference types="bun-types" />
import { test,expect } from 'bun:test';
import { PrismaClient } from '@prisma/client';
import { mkdtemp,rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { runAuditedCollection } from './collection-audit';
test('lease prevents duplicate concurrent collection and records outcomes',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'tender360-lease-')),url='file:'+join(dir,'test.db');
 const db=new PrismaClient({datasourceUrl:url}),old=process.env.ENABLE_PUBLISHER_COLLECTION;
 try{
 process.env.ENABLE_PUBLISHER_COLLECTION='true';
 execFileSync('bun',['x','prisma','db','push','--skip-generate'],{env:{...process.env,DATABASE_URL:url},stdio:'pipe'});
 let enter!:()=>void,release!:()=>void;
 const entered=new Promise<void>(r=>{enter=r}),wait=new Promise<void>(r=>{release=r});
 const first=runAuditedCollection(db,['world-bank'],async()=>{enter();await wait;return [{sourceId:'world-bank',status:'collected',attempts:1,sha256:'a'.repeat(64),fetchedAt:'2026-12-06T00:00:00Z'}]});
 await Promise.race([entered,first.then(()=>{throw Error('runner did not enter')})]);
 try{expect((await runAuditedCollection(db,['world-bank'])).status).toBe('busy')}finally{release()}
 expect((await first).status).toBe('collected');expect(await db.collectionRun.count()).toBe(1);
 await expect(runAuditedCollection(db,['world-bank'],async()=>[])).rejects.toThrow('Incomplete collection result');
 const failed=await db.collectionRun.findFirstOrThrow({where:{status:'failed'}});expect(failed.finishedAt).not.toBeNull();
 expect((await db.collectionLease.findUniqueOrThrow({where:{id:'publisher'}})).expiresAt.getTime()).toBe(0);
 }finally{if(old===undefined)delete process.env.ENABLE_PUBLISHER_COLLECTION;else process.env.ENABLE_PUBLISHER_COLLECTION=old;await db.$disconnect();await rm(dir,{recursive:true,force:true})}
},30000);
