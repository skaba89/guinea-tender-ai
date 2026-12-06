/// <reference types="bun-types" />
import { test,expect } from 'bun:test';
import { PrismaClient } from '@prisma/client';
import { mkdtemp,rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { reserveLoginAttempt } from './login-attempts';
test('persistent account budget cannot exceed five attempts under concurrency',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'tender360-attempts-')),url='file:'+join(dir,'test.db');
 const db=new PrismaClient({datasourceUrl:url});
 try{
 execFileSync('bun',['x','prisma','db','push','--skip-generate'],{env:{...process.env,DATABASE_URL:url},stdio:'pipe'});
 const key=randomBytes(32),now=new Date('2026-12-06T00:00:00Z');
 const results=await Promise.all(Array.from({length:8},()=>reserveLoginAttempt(db,'account:pilot@example.invalid',key,now)));
 expect(results.filter(Boolean).length).toBe(5);
 expect(await reserveLoginAttempt(db,'account:pilot@example.invalid',key,new Date(now.getTime()+600000))).toBe(true);
 }finally{await db.$disconnect();await rm(dir,{recursive:true,force:true})}
},30000);
