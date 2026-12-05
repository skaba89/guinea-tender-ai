/// <reference types="bun-types" />
import { test, expect } from 'bun:test';
import { PrismaClient } from '@prisma/client';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { createAuthenticatedSession,resolveSession,revokeSession } from './session-repository';
test('real database session stores digest and rejects expired or revoked tokens',async()=>{
  const dir=await mkdtemp(join(tmpdir(),'tender360-session-'));
  const url='file:'+join(dir,'test.db');
  const db=new PrismaClient({datasourceUrl:url});
  try {
    execFileSync('bun',['x','prisma','db','push','--skip-generate'],{env:{...process.env,DATABASE_URL:url},stdio:'pipe'});
    const user=await db.user.create({data:{email:'session@example.invalid'}});
    const issued=await createAuthenticatedSession(db,user.id);
    const stored=await db.authSession.findFirstOrThrow();
    expect(stored.tokenDigest).not.toBe(issued.token);
    expect((await resolveSession(db,issued.token))?.userId).toBe(user.id);
    expect(await resolveSession(db,issued.token,issued.expiresAt)).toBeNull();
    expect(await resolveSession(db,'invalid')).toBeNull();
    expect(await revokeSession(db,issued.token)).toBe(true);
    expect(await resolveSession(db,issued.token)).toBeNull();
    expect(await revokeSession(db,issued.token)).toBe(false);
  } finally {await db.$disconnect();await rm(dir,{recursive:true,force:true})}
},30000);
