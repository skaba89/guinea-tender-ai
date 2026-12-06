/// <reference types="bun-types" />
import { test,expect } from 'bun:test';
import { PrismaClient } from '@prisma/client';
import { mkdtemp,rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { sealMfaSecret } from './mfa-secret';
import { totpCode } from './totp';
import { consumeMfaCode } from './mfa-repository';
test('same MFA counter cannot be consumed twice concurrently',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'tender360-mfa-')),url='file:'+join(dir,'test.db');
 const db=new PrismaClient({datasourceUrl:url});
 try {
  execFileSync('bun',['x','prisma','db','push','--skip-generate'],{env:{...process.env,DATABASE_URL:url},stdio:'pipe'});
  const user=await db.user.create({data:{email:'mfa@example.invalid'}});
  const key=randomBytes(32),secret=randomBytes(20),now=3000;
  await db.mfaFactor.create({data:{userId:user.id,encryptedSecret:sealMfaSecret(secret,key,user.id),enabled:true}});
  const code=totpCode(secret,100);
  const results=await Promise.all([consumeMfaCode(db,user.id,code,key,now),consumeMfaCode(db,user.id,code,key,now)]);
  expect(results.filter(Boolean).length).toBe(1);
  expect(await consumeMfaCode(db,user.id,code,key,now)).toBe(false);
 }finally{await db.$disconnect();await rm(dir,{recursive:true,force:true})}
},30000);
