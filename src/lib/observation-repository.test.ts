/// <reference types="bun-types" />
import { test,expect } from 'bun:test';
import { PrismaClient } from '@prisma/client';
import { mkdtemp,rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { storeTenderObservation } from './observation-repository';
test('repeated collection is idempotent and amendments retain versions',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'tender360-observations-')),url='file:'+join(dir,'test.db');
 const db=new PrismaClient({datasourceUrl:url});
 try{
 execFileSync('bun',['x','prisma','db','push','--skip-generate'],{env:{...process.env,DATABASE_URL:url},stdio:'pipe'});
 const base={sourceId:'pilot',externalReference:'R1',title:'Demo',issuer:'Demo',sourceUrl:'https://example.invalid/a',country:'GN',fetchedAt:'2026-12-06T00:00:00Z',publishedAt:null,deadlineAt:null,status:'unknown',provenance:'demo'};
 const first=await storeTenderObservation(db,base),again=await storeTenderObservation(db,{...base,fetchedAt:'2026-12-06T01:00:00Z'});
 expect(first.id).toBe(again.id);
 await storeTenderObservation(db,{...base,title:'Amended'});
 expect(await db.tenderObservationVersion.count()).toBe(2);
 }finally{await db.$disconnect();await rm(dir,{recursive:true,force:true})}
},30000);
