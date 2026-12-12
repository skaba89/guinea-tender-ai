/// <reference types="bun-types" />
import { test,expect } from 'bun:test';
import { PrismaClient } from '@prisma/client';
import { mkdtemp,rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { clientNetwork, reserveLogin, reserveLoginAttempt } from './login-attempts';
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

test('behind a proxy, one network exhausting its budget does not block the others', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'tender360-attempts-')), url = 'file:' + join(dir, 'test.db');
  const db = new PrismaClient({ datasourceUrl: url });
  try {
    execFileSync('bun', ['x', 'prisma', 'db', 'push', '--skip-generate'], { env: { ...process.env, DATABASE_URL: url }, stdio: 'pipe' });
    const key = randomBytes(32), now = new Date('2026-12-06T00:00:00Z'), victim = 'pilot@example.invalid';
    let accepted = 0;
    for (let i = 0; i < 150; i++) if (await reserveLogin(db, i % 2 ? victim : `nobody${i}@example.invalid`, '203.0.113.1', key, now)) accepted++;
    expect(accepted).toBeLessThanOrEqual(30);
    expect(await reserveLogin(db, victim, '203.0.113.2', key, now)).toBe(true);
    // The same account attacked from many networks is still bounded.
    let spread = 0;
    for (let i = 0; i < 80; i++) if (await reserveLogin(db, victim, `198.51.100.${i}`, key, now)) spread++;
    expect(spread).toBeLessThan(50);
  } finally { await db.$disconnect(); await rm(dir, { recursive: true, force: true }); }
}, 60000);
test('the visitor cannot choose the network they are counted under', () => {
  expect(clientNetwork('203.0.113.9', false)).toBeNull();
  expect(clientNetwork('10.0.0.1, 203.0.113.9', true)).toBe('203.0.113.9');
  expect(clientNetwork('::ffff:203.0.113.9', true)).toBe('203.0.113.9');
  expect(clientNetwork('2001:db8:1:2:3:4:5:6', true)).toBe('2001:db8:1:2::/64');
  expect(clientNetwork('2001:0db8:1:2::9', true)).toBe('2001:db8:1:2::/64');
  expect(clientNetwork('2001:db8::1', true)).toBe('2001:db8:0:0::/64');
  for (const value of [null, '', 'unknown', '203.0.113.9, forged']) expect(clientNetwork(value, true)).toBeNull();
});
