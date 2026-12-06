/// <reference types="bun-types" />
import { test,expect } from 'bun:test';
import { mkdtemp,rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { PrismaClient } from '@prisma/client';
import { randomBytes } from 'node:crypto';
import { provisionCredential } from './credential-repository';
import { sealMfaSecret } from './mfa-secret';
test('pilot login HTTP qualification in isolated subprocess',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'tender360-login-http-')),url='file:'+join(dir,'test.db');
 const db=new PrismaClient({datasourceUrl:url});
 try{
 execFileSync('bun',['x','prisma','db','push','--skip-generate'],{env:{...process.env,DATABASE_URL:url},stdio:'pipe'});
 const key=randomBytes(32),secret=randomBytes(20),rateKey=randomBytes(32);
 const user=await db.user.create({data:{email:'pilot@example.invalid'}});
 await provisionCredential(db,user.id,'Pilot password 2026!');
 await db.mfaFactor.create({data:{userId:user.id,enabled:true,encryptedSecret:sealMfaSecret(secret,key,user.id)}});
 const script=`
 import {NextRequest} from 'next/server';
 import {POST} from './src/app/api/auth/login/route';
 import {SESSION_COOKIE} from './src/lib/session-http';
 import {resolveSession} from './src/lib/session-repository';
 import {db} from './src/lib/db';
 import {totpCode} from './src/lib/totp';
 const body={email:'pilot@example.invalid',password:'Pilot password 2026!',code:totpCode(Buffer.from(process.env.TEST_SECRET,'hex'),Math.floor(Date.now()/30000))};
 const make=(data,origin='https://pilot.example.invalid')=>new NextRequest('https://pilot.example.invalid/api/auth/login',{method:'POST',headers:{origin,'content-type':'application/json'},body:JSON.stringify(data)});
 try{
 const bad=await POST(make(body,'https://foreign.example.invalid'));if(bad.status!==403)throw Error('origin');
 const wrong=await POST(make({...body,password:'incorrect'}));if(wrong.status!==401)throw Error('password');
 const ok=await POST(make(body));if(ok.status!==200)throw Error('login '+ok.status);
 const cookie=ok.cookies.get(SESSION_COOKIE);if(!cookie?.value)throw Error('cookie');
 const flags=ok.headers.get('set-cookie')||'';if(!/HttpOnly/i.test(flags)||!/Secure/i.test(flags)||!/SameSite=Strict/i.test(flags))throw Error('flags');
 const session=await resolveSession(db,cookie.value);if(session?.userId!==process.env.TEST_USER)throw Error('session');
 const replay=await POST(make(body));if(replay.status!==401)throw Error('replay');
 }finally{await db.$disconnect()}
 `;
 execFileSync('bun',['-e',script],{env:{...process.env,DATABASE_URL:url,ENABLE_PILOT_LOGIN:'true',APP_ORIGIN:'https://pilot.example.invalid',MFA_ENCRYPTION_KEY_HEX:key.toString('hex'),LOGIN_RATE_KEY_HEX:rateKey.toString('hex'),TEST_SECRET:secret.toString('hex'),TEST_USER:user.id},stdio:'pipe',timeout:20000});
 expect(await db.authSession.count()).toBe(1);
 }finally{await db.$disconnect();await rm(dir,{recursive:true,force:true})}
},45000);
