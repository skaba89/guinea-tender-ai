/// <reference types="bun-types" />
import { test,expect } from 'bun:test';
import { PrismaClient } from '@prisma/client';
import { mkdtemp,rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { storeTenderObservation } from './observation-repository';
test('A B A reappearance updates latest sighting without duplicate content versions',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'tender360-reappearance-')),url='file:'+join(dir,'test.db');
 const db=new PrismaClient({datasourceUrl:url});
 try{
 execFileSync('bun',['x','prisma','db','push','--skip-generate'],{env:{...process.env,DATABASE_URL:url},stdio:'pipe'});
 const base={sourceId:'pilot',externalReference:'R1',title:'Demo',issuer:'Demo',sourceUrl:'https://example.invalid/a',country:'GN',fetchedAt:'2026-12-06T00:00:00Z',publishedAt:null,deadlineAt:null,status:'open',provenance:'demo'};
 const a=await storeTenderObservation(db,base);
 await storeTenderObservation(db,{...base,status:'cancelled',fetchedAt:'2026-12-06T01:00:00Z'});
 await storeTenderObservation(db,{...base,fetchedAt:'2026-12-06T02:00:00Z'});
 await storeTenderObservation(db,base);
 const latest=await db.tenderObservationVersion.findFirstOrThrow({orderBy:{fetchedAt:'desc'}});
 expect(latest.id).toBe(a.id);expect(latest.fetchedAt.toISOString()).toBe('2026-12-06T02:00:00.000Z');expect(await db.tenderObservationVersion.count()).toBe(2);
 }finally{await db.$disconnect();await rm(dir,{recursive:true,force:true})}
},30000);
