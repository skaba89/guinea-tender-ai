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
import { confirmPendingMfa } from './mfa-confirmation';
test('confirmation is atomic and consumes the first TOTP counter',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'tender360-confirm-')),url='file:'+join(dir,'test.db');
 const db=new PrismaClient({datasourceUrl:url});
 try{
 execFileSync('bun',['x','prisma','db','push','--skip-generate'],{env:{...process.env,DATABASE_URL:url},stdio:'pipe'});
 const user=await db.user.create({data:{email:'confirm@example.invalid'}});
 const key=randomBytes(32),secret=randomBytes(20);
 await db.mfaFactor.create({data:{userId:user.id,encryptedSecret:sealMfaSecret(secret,key,user.id)}});
 expect(await confirmPendingMfa(db,user.id,'invalid',key,3000)).toBe(false);
 const code=totpCode(secret,100);
 const results=await Promise.all([confirmPendingMfa(db,user.id,code,key,3000),confirmPendingMfa(db,user.id,code,key,3000)]);
 expect(results.filter(Boolean).length).toBe(1);
 expect(await consumeMfaCode(db,user.id,code,key,3000)).toBe(false);
 }finally{await db.$disconnect();await rm(dir,{recursive:true,force:true})}
},30000);
