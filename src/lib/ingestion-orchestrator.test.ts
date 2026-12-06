/// <reference types="bun-types" />
import { test,expect } from 'bun:test';
import { PrismaClient } from '@prisma/client';
import { mkdtemp,rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { ingestStructuredFeed } from './ingestion-orchestrator';
test('ingestion normalizes and persists repeated feed without duplicate versions',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'tender360-ingest-')),url='file:'+join(dir,'test.db');
 const db=new PrismaClient({datasourceUrl:url});
 try{
 execFileSync('bun',['x','prisma','db','push','--skip-generate'],{env:{...process.env,DATABASE_URL:url},stdio:'pipe'});
 const source={id:'pilot',origin:'https://example.invalid',country:'GN',provenance:'demo' as const};
 const payload={items:[{reference:'R1',title:'Demo',issuer:'Fixture',url:'/notice/1',publishedAt:null,deadlineAt:null,status:'open'}]};
 expect((await ingestStructuredFeed(db,payload,source,'2026-12-06T00:00:00Z')).processed).toBe(1);
 await ingestStructuredFeed(db,payload,source,'2026-12-06T01:00:00Z');
 expect(await db.tenderObservationVersion.count()).toBe(1);
 await expect(ingestStructuredFeed(db,{items:[...payload.items,...payload.items]},source,'2026-12-06T02:00:00Z')).rejects.toThrow();
 expect(await db.tenderObservationVersion.count()).toBe(1);
 }finally{await db.$disconnect();await rm(dir,{recursive:true,force:true})}
},30000);
