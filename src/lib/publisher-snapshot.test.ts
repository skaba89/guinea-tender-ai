/// <reference types="bun-types" />
import {test,expect} from 'bun:test';
import {PrismaClient} from '@prisma/client';
import {createHash} from 'node:crypto';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {execFileSync} from 'node:child_process';
import {persistPublisherSnapshot} from './publisher-snapshot';
import {procurementSources} from './public-source-collector';
test('snapshot persistence is idempotent and rejects tampered data',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'t360-snapshot-')),url='file:'+join(dir,'test.db'),db=new PrismaClient({datasourceUrl:url});
 try{
 execFileSync('bun',['x','prisma','db','push','--skip-generate'],{env:{...process.env,DATABASE_URL:url},stdio:'pipe'});
 const text='{"fixture":true}',snapshot={sourceId:'world-bank' as const,sourceUrl:procurementSources['world-bank'].url,kind:'json' as const,text,sha256:createHash('sha256').update(text).digest('hex'),fetchedAt:'2026-12-06T00:00:00Z'};
 const id=await persistPublisherSnapshot(db,snapshot);expect(await persistPublisherSnapshot(db,{...snapshot,fetchedAt:'2026-12-06T01:00:00Z'})).toBe(id);
 expect(await db.publisherSnapshot.count()).toBe(1);
 expect((await db.publisherSnapshot.findUniqueOrThrow({where:{id}})).lastSeenAt.toISOString()).toBe('2026-12-06T01:00:00.000Z');
 await expect(persistPublisherSnapshot(db,{...snapshot,text:'tampered'})).rejects.toThrow();
 }finally{await db.$disconnect();await rm(dir,{recursive:true,force:true})}
},30000);
