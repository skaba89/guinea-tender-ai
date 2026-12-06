/// <reference types="bun-types" />
import { test,expect } from 'bun:test';
import { PrismaClient } from '@prisma/client';
import { mkdtemp,rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { provisionCredential,verifyCredential } from './credential-repository';
test('credentials are hashed and cannot be overwritten by provisioning',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'tender360-credentials-')),url='file:'+join(dir,'test.db');
 const db=new PrismaClient({datasourceUrl:url});
 try{
 execFileSync('bun',['x','prisma','db','push','--skip-generate'],{env:{...process.env,DATABASE_URL:url},stdio:'pipe'});
 const user=await db.user.create({data:{email:'credential@example.invalid'}});
 const password='Synthetic-password-2026';
 await provisionCredential(db,user.id,password);
 expect((await db.passwordCredential.findUniqueOrThrow({where:{userId:user.id}})).passwordHash).not.toContain(password);
 expect(await verifyCredential(db,user.id,password)).toBe(true);
 expect(await verifyCredential(db,user.id,'incorrect-password')).toBe(false);
 await expect(provisionCredential(db,user.id,'Replacement-password')).rejects.toThrow();
 expect(await verifyCredential(db,user.id,password)).toBe(true);
 }finally{await db.$disconnect();await rm(dir,{recursive:true,force:true})}
},30000);
