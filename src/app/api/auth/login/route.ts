import { NextRequest,NextResponse } from 'next/server';
import { z } from 'zod';
import { db } from '@/lib/db';
import { readBoundedJson,RequestBodyError } from '@/lib/bounded-json';
import { clientNetwork,reserveLogin } from '@/lib/login-attempts';
import { verifyPassword } from '@/lib/password';
import { consumeMfaCode } from '@/lib/mfa-repository';
import { createAuthenticatedSession } from '@/lib/session-repository';
import { setSessionCookie } from '@/lib/session-http';
const schema=z.object({email:z.string().trim().email().max(254),password:z.string().min(1).max(1024),code:z.string().regex(/^\d{6}$/)}).strict();
const reply=(body:unknown,status=200)=>NextResponse.json(body,{status,headers:{'Cache-Control':'no-store'}});
const invalid=()=>reply({error:'Invalid credentials or MFA'},401);
// Pilot only: provisioned MFA users; activation requires trusted edge controls and managed keys.
export async function POST(request:NextRequest){
 try{
 if(process.env.ENABLE_PILOT_LOGIN!=='true')return reply({error:'Login unavailable'},503);
 if(!process.env.APP_ORIGIN||request.headers.get('origin')!==process.env.APP_ORIGIN)return reply({error:'Forbidden'},403);
 const parsed=schema.safeParse(await readBoundedJson(request,8192));if(!parsed.success)return invalid();
 const keyHex=process.env.MFA_ENCRYPTION_KEY_HEX||'',rateHex=process.env.LOGIN_RATE_KEY_HEX||'';
 if(!/^[a-fA-F0-9]{64}$/.test(keyHex)||! /^[a-fA-F0-9]{64}$/.test(rateHex)||keyHex.toLowerCase()===rateHex.toLowerCase())return reply({error:'Login unavailable'},503);
 const rateKey=Buffer.from(rateHex,'hex'),email=parsed.data.email.toLowerCase();
 if(!await reserveLogin(db,email,clientNetwork(request.headers.get('x-forwarded-for')),rateKey))return reply({error:'Too many attempts'},429);
 const user=await db.user.findUnique({where:{email},select:{id:true,passwordCredential:{select:{passwordHash:true}}}});
 const dummy='scrypt-v1:'+'0'.repeat(32)+':'+'0'.repeat(128);
 const valid=await verifyPassword(parsed.data.password,user?.passwordCredential?.passwordHash||dummy);
 if(!user?.passwordCredential||!valid||!await consumeMfaCode(db,user.id,parsed.data.code,Buffer.from(keyHex,'hex')))return invalid();
 const session=await createAuthenticatedSession(db,user.id);
 await db.loginAttempt.deleteMany({where:{expiresAt:{lt:new Date()}}}).catch(()=>undefined);
 const response=reply({ok:true});setSessionCookie(response,session.token,session.expiresAt);return response;
 }catch(e){if(e instanceof RequestBodyError)return reply({error:e.message},e.status);return reply({error:'Login unavailable'},503)}
}
